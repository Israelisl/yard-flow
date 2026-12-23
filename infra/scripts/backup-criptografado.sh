#!/usr/bin/env bash
set -euo pipefail

# Backup base diário com criptografia autenticada (age, chave pública no servidor).
# A chave privada NUNCA fica no servidor; guarde-a offline em local seguro.
# O envio contínuo de WAL a cada 5 minutos é feito separadamente por enviar-wal.sh.
#
# Variáveis obrigatórias:
#   BACKUP_AGE_PUBLIC_KEY  - chave pública age (age1...) mantida no servidor
# Variáveis opcionais:
#   POSTGRES_CONTAINER     - nome do container Postgres (padrão: yard-flow-db-prod)
#   PGUSER                 - usuário admin do Postgres (padrão: postgres)
#   BACKUP_DIR             - diretório local de saída (padrão: /var/backups/yard-flow)
#   BACKUP_DESTINO         - segundo local: pasta em outro disco OU s3://bucket/prefixo
#                            (BACKUP_S3_URI, o nome antigo, continua valendo)
#   BACKUP_RETENCAO_DIAS   - apaga do destino os backups base com mais de N dias e os WALs de WAL_DESTINO que só
#                            serviam a eles (padrão: não apaga). Sem destino, vale para BACKUP_DIR.
#                            Em s3:// nada é apagado: quem expira é a regra de ciclo de vida do bucket.
#   BACKUP_LOCAL_RETENCAO_DIAS - apaga de BACKUP_DIR as cópias com mais de N dias já presentes no destino
#   WAL_DESTINO            - a mesma pasta usada por enviar-wal.sh, para limpar os WALs

: "${BACKUP_AGE_PUBLIC_KEY:?Defina BACKUP_AGE_PUBLIC_KEY (chave pública age1...)}"

if ! command -v age >/dev/null 2>&1; then
  echo "[backup] comando 'age' não encontrado. Instale o pacote age antes de executar." >&2
  exit 1
fi

BACKUP_DIR="${BACKUP_DIR:-/var/backups/yard-flow}"
POSTGRES_CONTAINER="${POSTGRES_CONTAINER:-yard-flow-db-prod}"
PGUSER="${PGUSER:-postgres}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
ARQUIVO_FINAL="${BACKUP_DIR}/base_${TIMESTAMP}.tar.gz.age"

DESTINO="${BACKUP_DESTINO:-${BACKUP_S3_URI:-}}"
DESTINO="${DESTINO%/}"

for var in BACKUP_RETENCAO_DIAS BACKUP_LOCAL_RETENCAO_DIAS; do
  if [[ -n "${!var:-}" && ! "${!var}" =~ ^[1-9][0-9]*$ ]]; then
    echo "[backup] ${var} deve ser um número inteiro de dias maior que zero." >&2
    exit 1
  fi
done

umask 077
mkdir -p "${BACKUP_DIR}"
# restos de execuções interrompidas têm o tamanho do banco inteiro
find "${BACKUP_DIR}" -maxdepth 1 -type f -name 'base_*.tar.gz.age.tmp' -mmin +1440 -delete

echo "[backup] iniciando pg_basebackup autenticado (age) em ${TIMESTAMP}"

docker exec "${POSTGRES_CONTAINER}" \
  pg_basebackup -U "${PGUSER}" -D - -Ft -z -X fetch \
  | age -r "${BACKUP_AGE_PUBLIC_KEY}" -o "${ARQUIVO_FINAL}.tmp"
# falha no meio deixa só o .tmp: um backup parcial nunca aparece com nome de backup pronto
mv -- "${ARQUIVO_FINAL}.tmp" "${ARQUIVO_FINAL}"

echo "[backup] arquivo criptografado gerado: $(basename "${ARQUIVO_FINAL}")"

if [[ -n "${DESTINO}" ]]; then
  echo "[backup] enviando cópia autenticada para o segundo local"
  if [[ "${DESTINO}" == s3://* ]]; then
    aws s3 cp "${ARQUIVO_FINAL}" "${DESTINO}/$(basename "${ARQUIVO_FINAL}")" --only-show-errors
  else
    mkdir -p "${DESTINO}"
    cp -- "${ARQUIVO_FINAL}" "${DESTINO}/$(basename "${ARQUIVO_FINAL}").tmp"
    mv -- "${DESTINO}/$(basename "${ARQUIVO_FINAL}").tmp" "${DESTINO}/$(basename "${ARQUIVO_FINAL}")"
  fi
fi

# A limpeza só roda depois de o backup novo estar pronto e copiado (set -e): se o backup parar, nada é apagado.

# Lista em ordem de data os backups base de uma pasta com mais de N dias, pela data do nome; nunca o recém-criado.
bases_vencidas() {
  local limite arq nome
  limite="$(date -u -d "$2 days ago" +%Y%m%dT%H%M%SZ)"
  for arq in "$1"/base_*.tar.gz.age; do
    nome="$(basename "${arq}")"
    [[ "${nome}" =~ ^base_([0-9]{8}T[0-9]{6}Z)\.tar\.gz\.age$ && "${nome}" != "$(basename "${ARQUIVO_FINAL}")" ]] || continue
    [[ "${BASH_REMATCH[1]}" < "${limite}" ]] && echo "${arq}"
  done
  return 0
}

# "tamanho nome" de cada backup no destino
listar_destino() {
  if [[ "${DESTINO}" == s3://* ]]; then
    aws s3 ls "${DESTINO}/" | awk 'NF == 4 { print $3, $4 }'
  else
    find "${DESTINO}" -maxdepth 1 -type f -printf '%s %f\n'
  fi
}

if [[ -n "${DESTINO}" && -n "${BACKUP_LOCAL_RETENCAO_DIAS:-}" ]]; then
  NO_DESTINO="$(listar_destino)"
  while IFS= read -r arq; do
    [[ -n "${arq}" ]] || continue
    if grep -qxF "$(stat -c %s "${arq}") $(basename "${arq}")" <<< "${NO_DESTINO}"; then
      rm -- "${arq}"
      echo "[backup] cópia local vencida apagada: $(basename "${arq}")"
    else
      echo "[backup] AVISO: $(basename "${arq}") venceu, mas não está completo no destino; mantido no servidor." >&2
    fi
  done <<< "$(bases_vencidas "${BACKUP_DIR}" "${BACKUP_LOCAL_RETENCAO_DIAS}")"
fi

GUARDA="${DESTINO:-${BACKUP_DIR}}"
if [[ -n "${BACKUP_RETENCAO_DIAS:-}" && "${GUARDA}" != s3://* ]]; then
  while IFS= read -r arq; do
    [[ -n "${arq}" ]] || continue
    rm -- "${arq}"
    echo "[backup] backup base vencido apagado: $(basename "${arq}")"
  done <<< "$(bases_vencidas "${GUARDA}" "${BACKUP_RETENCAO_DIAS}")"

  if [[ -n "${WAL_DESTINO:-}" && "${WAL_DESTINO}" != s3://* && -d "${WAL_DESTINO}" ]]; then
    MAIS_ANTIGO=""
    for arq in "${GUARDA}"/base_*.tar.gz.age; do
      if [[ "$(basename "${arq}")" =~ ^base_([0-9]{4})([0-9]{2})([0-9]{2})T([0-9]{2})([0-9]{2})([0-9]{2})Z\.tar\.gz\.age$ ]]; then
        r=("${BASH_REMATCH[@]}")
        MAIS_ANTIGO="${r[1]}-${r[2]}-${r[3]} ${r[4]}:${r[5]}:${r[6]} UTC"
        break
      fi
    done
    # Todo WAL que um backup usa chega ao destino depois do início dele; 1 dia de folga cobre relógio diferente.
    # O filtro pelo nome deixa de fora os .history, necessários para seguir a linha do tempo.
    if [[ -n "${MAIS_ANTIGO}" ]]; then
      CORTE="$(($(date -u -d "${MAIS_ANTIGO}" +%s) - 86400))"
      APAGADOS="$(find "${WAL_DESTINO}" -maxdepth 1 -type f -regextype posix-extended \
        -regex '.*/[0-9A-F]{24}(\.[0-9A-F]{8}\.backup)?(\.gz)?\.age' ! -newermt "@${CORTE}" -print -delete | wc -l)"
      echo "[backup] WALs vencidos apagados do destino: ${APAGADOS}"
    fi
  fi
fi

echo "[backup] concluído com sucesso em $(date -u +%Y%m%dT%H%M%SZ)"

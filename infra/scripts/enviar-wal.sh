#!/usr/bin/env bash
set -euo pipefail

# Envio incremental de arquivos WAL arquivados (agendar a cada 5 minutos).
# Comprime, cifra com age (o WAL contém os dados de todas as empresas) e copia APENAS arquivos novos para um
# segundo local (outro disco, Drive montado ou bucket S3), sem sobrescrever o que já está no destino.
#
# Variáveis obrigatórias:
#   WAL_ARCHIVE_DIR        - diretório local onde o PostgreSQL arquiva os WALs
#   WAL_DESTINO            - pasta de destino (ex.: /mnt/disco2/yard-flow-wal) OU URI s3://bucket/prefixo
#   BACKUP_AGE_PUBLIC_KEY  - chave pública age (age1...), a mesma do backup base
# Variável opcional:
#   WAL_RETENCAO_DIAS      - apaga do diretório LOCAL os WALs já enviados há mais de N dias (padrão: não apaga)

: "${WAL_ARCHIVE_DIR:?Defina WAL_ARCHIVE_DIR com o diretório de WAL arquivado}"
: "${WAL_DESTINO:?Defina WAL_DESTINO (caminho local em outro disco ou s3://bucket/prefixo)}"
: "${BACKUP_AGE_PUBLIC_KEY:?Defina BACKUP_AGE_PUBLIC_KEY (chave pública age1...)}"

if ! command -v age > /dev/null 2>&1; then
  echo "[wal] comando 'age' não encontrado. Instale o pacote age antes de executar." >&2
  exit 1
fi

if [[ ! -d "${WAL_ARCHIVE_DIR}" ]]; then
  echo "[wal] diretório de origem não encontrado: ${WAL_ARCHIVE_DIR}" >&2
  exit 1
fi

# um envio demorado não pode se sobrepor ao da próxima execução
exec 9< "${WAL_ARCHIVE_DIR}"
if ! flock -n 9; then
  echo "[wal] outro envio ainda está em andamento; nada a fazer." >&2
  exit 0
fi

if [[ -n "${WAL_RETENCAO_DIAS:-}" && ! "${WAL_RETENCAO_DIAS}" =~ ^[1-9][0-9]*$ ]]; then
  echo "[wal] WAL_RETENCAO_DIAS deve ser um número inteiro de dias maior que zero." >&2
  exit 1
fi

umask 077
DESTINO="${WAL_DESTINO%/}"
TEMP="$(mktemp)"
trap 'rm -f -- "${TEMP}"' EXIT
COPIADOS=0
IGNORADOS=0
REMOVIDOS=0

listar_destino() {
  if [[ "${DESTINO}" == s3://* ]]; then
    local saida
    # prefixo ainda vazio devolve erro sem mensagem; com mensagem é falha de verdade, e reenviar tudo seria errado
    if ! saida="$(aws s3 ls "${DESTINO}/" 2>&1)" && [[ -n "${saida}" ]]; then
      echo "[wal] não foi possível listar ${DESTINO}: ${saida}" >&2
      return 1
    fi
    awk 'NF == 4 { print $4 }' <<< "${saida}"
  else
    find "${DESTINO}" -maxdepth 1 -type f -printf '%f\n'
  fi
}

enviar() {
  # comprimir antes de cifrar: o conteúdo cifrado não comprime
  gzip -c -- "$1" | age -r "${BACKUP_AGE_PUBLIC_KEY}" -o "${TEMP}"
  if [[ "${DESTINO}" == s3://* ]]; then
    aws s3 cp "${TEMP}" "${DESTINO}/$2" --only-show-errors
  else
    # o nome final só aparece com o arquivo completo: uma cópia interrompida é refeita na próxima vez
    cp -- "${TEMP}" "${DESTINO}/$2.tmp"
    mv -- "${DESTINO}/$2.tmp" "${DESTINO}/$2"
  fi
}

[[ "${DESTINO}" == s3://* ]] || mkdir -p "${DESTINO}"

# uma listagem só: consultar o S3 arquivo por arquivo passaria dos 5 minutos com dias de WAL guardado
LISTA="$(listar_destino)"
declare -A ENVIADOS=()
while IFS= read -r nome; do
  [[ -z "${nome}" ]] || ENVIADOS["${nome}"]=1
done <<< "${LISTA}"

for arq in "${WAL_ARCHIVE_DIR}"/*; do
  # .tmp é um WAL que o PostgreSQL ainda está gravando
  [[ -f "${arq}" && "${arq}" != *.tmp ]] || continue
  nome="$(basename "${arq}")"
  # .age sem .gz é o formato antigo, sem compressão: vale como enviado
  if [[ -n "${ENVIADOS["${nome}.gz.age"]:-}" || -n "${ENVIADOS["${nome}.age"]:-}" ]]; then
    IGNORADOS=$((IGNORADOS + 1))
    if [[ -n "${WAL_RETENCAO_DIAS:-}" && -n "$(find "${arq}" -mmin "+$((WAL_RETENCAO_DIAS * 1440))")" ]]; then
      rm -- "${arq}"
      REMOVIDOS=$((REMOVIDOS + 1))
    fi
    continue
  fi
  enviar "${arq}" "${nome}.gz.age"
  COPIADOS=$((COPIADOS + 1))
done

echo "[wal] concluído: copiados=${COPIADOS}, ja_existentes=${IGNORADOS}, removidos_do_local=${REMOVIDOS}"

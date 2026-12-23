#!/usr/bin/env bash
set -euo pipefail

# Restauração de backup base criptografado com age em diretório limpo de dados PostgreSQL,
# com suporte opcional a recuperação pontual (PITR via RECOVERY_TARGET_TIME).
#
# ATENÇÃO CRÍTICA:
#   A criptografia age é autenticada por chave pública/privada.
#   PERDER A CHAVE PRIVADA EQUIVALE A PERDER DEFINITIVAMENTE O BACKUP.
#   Qualquer adulteração (até 1 único byte) faz a decriptação falhar imediatamente.
#
# Uso:
#   BACKUP_AGE_IDENTITY_FILE=/caminho/chave-privada.txt ./restaurar-banco.sh /caminho/base.tar.gz.age /caminho/pgdata_limpo
#
# Para PITR até um instante específico (UTC):
#   WAL_ARCHIVE_DIR=/caminho/wal RECOVERY_TARGET_TIME="2026-12-21 15:30:00+00" \
#   BACKUP_AGE_IDENTITY_FILE=/caminho/chave-privada.txt ./restaurar-banco.sh /caminho/base.tar.gz.age /caminho/pgdata_limpo

echo "[restauracao] AVISO: perder a chave privada age significa perder definitivamente todos os backups cifrados com ela."

: "${BACKUP_AGE_IDENTITY_FILE:?Defina BACKUP_AGE_IDENTITY_FILE apontando para a chave privada age (mantida offline)}"

if ! command -v age >/dev/null 2>&1; then
  echo "[restauracao] comando 'age' não encontrado. Instale o pacote age antes de executar." >&2
  exit 1
fi

ARQUIVO_AGE="${1:?Informe o caminho do backup .tar.gz.age}"
DESTINO_PGDATA="${2:?Informe o diretório limpo de destino para o PGDATA}"

if [[ ! -f "${BACKUP_AGE_IDENTITY_FILE}" ]]; then
  echo "[restauracao] chave privada não encontrada: ${BACKUP_AGE_IDENTITY_FILE}" >&2
  exit 1
fi

if [[ ! -f "${ARQUIVO_AGE}" ]]; then
  echo "[restauracao] arquivo não encontrado: ${ARQUIVO_AGE}" >&2
  exit 1
fi

if [[ -d "${DESTINO_PGDATA}" && -n "$(ls -A "${DESTINO_PGDATA}")" ]]; then
  echo "[restauracao] o diretório de destino precisa estar vazio: ${DESTINO_PGDATA}" >&2
  exit 1
fi

# o valor vai para postgresql.auto.conf: só data e hora com fuso, para não injetar configuração nem errar o instante
FORMATO_INSTANTE='^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?([+-][0-9]{2}(:[0-9]{2})?|Z| UTC)$'
if [[ -n "${RECOVERY_TARGET_TIME:-}" && ! "${RECOVERY_TARGET_TIME}" =~ ${FORMATO_INSTANTE} ]]; then
  echo "[restauracao] RECOVERY_TARGET_TIME inválido. Use AAAA-MM-DD HH:MM:SS+00." >&2
  exit 1
fi

mkdir -p "${DESTINO_PGDATA}"
chmod 700 "${DESTINO_PGDATA}"

echo "[restauracao] validando autenticidade, decifrando (age) e extraindo backup base"
age -d -i "${BACKUP_AGE_IDENTITY_FILE}" "${ARQUIVO_AGE}" \
  | tar -xzf - -C "${DESTINO_PGDATA}"

if [[ -n "${RECOVERY_TARGET_TIME:-}" ]]; then
  : "${WAL_ARCHIVE_DIR:?Para PITR, informe WAL_ARCHIVE_DIR com os arquivos WAL}"
  # WALs vindos do segundo local estão cifrados (.gz.age, ou .age no formato antigo, sem compressão):
  # decifra para uma pasta ao lado do PGDATA
  if compgen -G "${WAL_ARCHIVE_DIR}/*.age" > /dev/null; then
    WAL_DECIFRADO="${DESTINO_PGDATA%/}_wal"
    mkdir -m 700 "${WAL_DECIFRADO}"
    # WAL anterior ao início do backup base não é usado: decifrar 30 dias ocuparia 16 MB por arquivo à toa
    INICIO="$(sed -n 's/^START WAL LOCATION: .*(file \([0-9A-F]\{24\}\)).*/\1/p' "${DESTINO_PGDATA}/backup_label")"
    for arq in "${WAL_ARCHIVE_DIR}"/*.age; do
      nome="$(basename "${arq}" .age)"
      # os 8 primeiros dígitos são a linha do tempo; a posição no WAL são os 16 seguintes
      if [[ -n "${INICIO}" && "${nome}" =~ ^[0-9A-F]{24} && "${nome:8:16}" < "${INICIO:8:16}" ]]; then
        continue
      fi
      if [[ "${nome}" == *.gz ]]; then
        age -d -i "${BACKUP_AGE_IDENTITY_FILE}" "${arq}" | gzip -dc > "${WAL_DECIFRADO}/${nome%.gz}"
      else
        age -d -i "${BACKUP_AGE_IDENTITY_FILE}" -o "${WAL_DECIFRADO}/${nome}" "${arq}"
      fi
    done
    WAL_ARCHIVE_DIR="${WAL_DECIFRADO}"
    echo "[restauracao] WALs decifrados em ${WAL_DECIFRADO}. Apague essa pasta depois de conferir a restauração."
  fi
  if [[ "${WAL_ARCHIVE_DIR}" == *"'"* || "${WAL_ARCHIVE_DIR}" == *'"'* ]]; then
    echo "[restauracao] WAL_ARCHIVE_DIR não pode conter aspas simples ou duplas." >&2
    exit 1
  fi
  echo "[restauracao] configurando PITR até ${RECOVERY_TARGET_TIME}"
  touch "${DESTINO_PGDATA}/recovery.signal"
  {
    echo "restore_command = 'cp \"${WAL_ARCHIVE_DIR}/%f\" \"%p\"'"
    echo "recovery_target_time = '${RECOVERY_TARGET_TIME}'"
    echo "recovery_target_action = 'promote'"
  } >> "${DESTINO_PGDATA}/postgresql.auto.conf"
fi

echo "[restauracao] arquivos prontos em ${DESTINO_PGDATA}. Suba o PostgreSQL isolado e confira contagens por tabela."

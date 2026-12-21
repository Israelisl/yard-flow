#!/usr/bin/env bash
set -euo pipefail

# Backup base diário criptografado (AES-256-CBC + PBKDF2) com envio opcional
# para segunda cópia externa imutável (bucket S3-compatível com credencial somente-gravação).
#
# Variáveis obrigatórias:
#   BACKUP_PASSPHRASE  - senha forte mantida fora do repositório
#   PGHOST / PGPORT / PGUSER / PGPASSWORD (ou POSTGRES_CONTAINER)
# Variáveis opcionais:
#   BACKUP_DIR         - diretório local temporário/de saída (padrão: /var/backups/yard-flow)
#   BACKUP_S3_URI      - destino imutável (ex.: s3://bucket-imutavel/yard-flow/base)
#   WAL_ARCHIVE_DIR    - diretório de WALs arquivados para sincronizar junto

: "${BACKUP_PASSPHRASE:?Defina BACKUP_PASSPHRASE no ambiente antes de executar}"

BACKUP_DIR="${BACKUP_DIR:-/var/backups/yard-flow}"
POSTGRES_CONTAINER="${POSTGRES_CONTAINER:-yard-flow-db-prod}"
PGUSER="${PGUSER:-postgres}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
ARQUIVO_FINAL="${BACKUP_DIR}/base_${TIMESTAMP}.tar.gz.enc"
ARQUIVO_SHA="${ARQUIVO_FINAL}.sha256"

mkdir -p "${BACKUP_DIR}"
umask 077

echo "[backup] iniciando pg_basebackup criptografado em ${TIMESTAMP}"

docker exec "${POSTGRES_CONTAINER}" \
  pg_basebackup -U "${PGUSER}" -D - -Ft -z -X fetch \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE \
    -out "${ARQUIVO_FINAL}"

sha256sum "${ARQUIVO_FINAL}" > "${ARQUIVO_SHA}"
echo "[backup] arquivo local gerado: $(basename "${ARQUIVO_FINAL}")"

if [[ -n "${BACKUP_S3_URI:-}" ]]; then
  echo "[backup] enviando cópia criptografada para destino externo imutável"
  aws s3 cp "${ARQUIVO_FINAL}" "${BACKUP_S3_URI}/$(basename "${ARQUIVO_FINAL}")" --only-show-errors
  aws s3 cp "${ARQUIVO_SHA}" "${BACKUP_S3_URI}/$(basename "${ARQUIVO_SHA}")" --only-show-errors

  if [[ -n "${WAL_ARCHIVE_DIR:-}" && -d "${WAL_ARCHIVE_DIR}" ]]; then
    echo "[backup] sincronizando WALs arquivados (somente adição, sem --delete)"
    aws s3 sync "${WAL_ARCHIVE_DIR}" "${BACKUP_S3_URI%/base}/wal" --only-show-errors
  fi
fi

echo "[backup] concluído com sucesso em $(date -u +%Y%m%dT%H%M%SZ)"

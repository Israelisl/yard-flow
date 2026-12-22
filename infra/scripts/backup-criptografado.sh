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
#   BACKUP_S3_URI          - destino externo opcional (ex.: s3://bucket-imutavel/yard-flow/base)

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

umask 077
mkdir -p "${BACKUP_DIR}"

echo "[backup] iniciando pg_basebackup autenticado (age) em ${TIMESTAMP}"

docker exec "${POSTGRES_CONTAINER}" \
  pg_basebackup -U "${PGUSER}" -D - -Ft -z -X fetch \
  | age -r "${BACKUP_AGE_PUBLIC_KEY}" -o "${ARQUIVO_FINAL}.tmp"
# falha no meio deixa só o .tmp: um backup parcial nunca aparece com nome de backup pronto
mv -- "${ARQUIVO_FINAL}.tmp" "${ARQUIVO_FINAL}"

echo "[backup] arquivo criptografado gerado: $(basename "${ARQUIVO_FINAL}")"

if [[ -n "${BACKUP_S3_URI:-}" ]]; then
  echo "[backup] enviando cópia autenticada para destino externo"
  aws s3 cp "${ARQUIVO_FINAL}" "${BACKUP_S3_URI%/}/$(basename "${ARQUIVO_FINAL}")" --only-show-errors
fi

echo "[backup] concluído com sucesso em $(date -u +%Y%m%dT%H%M%SZ)"

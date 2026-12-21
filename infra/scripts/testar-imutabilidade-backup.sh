#!/usr/bin/env bash
set -euo pipefail

# Teste negativo real de imutabilidade:
# Executa com a credencial da VPS e comprova que ela RECEBE NEGAÇÃO ao tentar
# apagar um objeto de backup na segunda cópia externa.
#
# Uso:
#   ./testar-imutabilidade-backup.sh s3://bucket-imutavel/yard-flow/base/base_exemplo.tar.gz.enc

OBJETO_S3="${1:?Informe a URI S3 completa do objeto de backup a testar}"

echo "[imutabilidade] tentando apagar ${OBJETO_S3} com a credencial da VPS (deve falhar)"
set +e
SAIDA="$(aws s3 rm "${OBJETO_S3}" 2>&1)"
CODIGO=$?
set -e

if [[ ${CODIGO} -eq 0 ]]; then
  echo "[imutabilidade] FALHA CRÍTICA: a credencial da VPS conseguiu apagar o backup!" >&2
  exit 1
fi

echo "[imutabilidade] negação confirmada (código ${CODIGO}): ${SAIDA}"

echo "[imutabilidade] confirmando que o objeto continua intacto"
aws s3 ls "${OBJETO_S3}" > /dev/null
echo "[imutabilidade] OK: exclusão negada e cópia preservada."

#!/usr/bin/env bash
set -euo pipefail

# Envio incremental de arquivos WAL arquivados (agendar a cada 5 minutos).
# Copia APENAS arquivos novos para um segundo local (outro disco, Drive montado ou bucket S3),
# sem nunca apagar nem sobrescrever arquivos já presentes no destino.
#
# Variáveis obrigatórias:
#   WAL_ARCHIVE_DIR  - diretório local onde o PostgreSQL arquiva os WALs
#   WAL_DESTINO      - pasta de destino (ex.: /mnt/disco2/yard-flow-wal) OU URI s3://bucket/prefixo

: "${WAL_ARCHIVE_DIR:?Defina WAL_ARCHIVE_DIR com o diretório de WAL arquivado}"
: "${WAL_DESTINO:?Defina WAL_DESTINO (caminho local em outro disco ou s3://bucket/prefixo)}"

if [[ ! -d "${WAL_ARCHIVE_DIR}" ]]; then
  echo "[wal] diretório de origem não encontrado: ${WAL_ARCHIVE_DIR}" >&2
  exit 1
fi

COPIADOS=0
IGNORADOS=0

if [[ "${WAL_DESTINO}" == s3://* ]]; then
  DESTINO_LIMPO="${WAL_DESTINO%/}"
  for arq in "${WAL_ARCHIVE_DIR}"/*; do
    [[ -f "${arq}" ]] || continue
    nome="$(basename "${arq}")"
    if aws s3 ls "${DESTINO_LIMPO}/${nome}" > /dev/null 2>&1; then
      IGNORADOS=$((IGNORADOS + 1))
      continue
    fi
    aws s3 cp "${arq}" "${DESTINO_LIMPO}/${nome}" --only-show-errors
    COPIADOS=$((COPIADOS + 1))
  done
else
  mkdir -p "${WAL_DESTINO}"
  for arq in "${WAL_ARCHIVE_DIR}"/*; do
    [[ -f "${arq}" ]] || continue
    nome="$(basename "${arq}")"
    destino_arq="${WAL_DESTINO%/}/${nome}"
    if [[ -e "${destino_arq}" ]]; then
      IGNORADOS=$((IGNORADOS + 1))
      continue
    fi
    cp -n -- "${arq}" "${destino_arq}"
    COPIADOS=$((COPIADOS + 1))
  done
fi

echo "[wal] concluído: copiados=${COPIADOS}, ja_existentes=${IGNORADOS}"

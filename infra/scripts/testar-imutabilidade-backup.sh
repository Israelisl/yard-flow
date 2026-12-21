#!/usr/bin/env bash
set -euo pipefail

# Teste negativo real de imutabilidade em bucket S3 versionado:
# Em bucket versionado, `aws s3 rm` apenas cria delete marker e pode mascarar falha de permissão.
# Este script obtém o VersionId real, tenta apagar a versão via `s3api delete-object --version-id`
# com a credencial da VPS (deve FALHAR) e valida via `list-object-versions` que não há
# DeleteMarker mais recente e que a versão original continua intacta.
#
# Uso:
#   ./testar-imutabilidade-backup.sh bucket-imutavel yard-flow/base/base_exemplo.tar.gz.age

BUCKET="${1:?Informe o nome do bucket S3 versionado}"
CHAVE="${2:?Informe a chave (key) completa do objeto de backup}"

VERSION_ID="$(aws s3api list-object-versions \
  --bucket "${BUCKET}" \
  --prefix "${CHAVE}" \
  --query "Versions[?Key=='${CHAVE}' && IsLatest==\`true\`].VersionId | [0]" \
  --output text)"

if [[ -z "${VERSION_ID}" || "${VERSION_ID}" == "None" ]]; then
  echo "[imutabilidade] versão ativa não encontrada para s3://${BUCKET}/${CHAVE}" >&2
  exit 1
fi

echo "[imutabilidade] tentando apagar versão ${VERSION_ID} de s3://${BUCKET}/${CHAVE} (deve falhar)"
set +e
SAIDA="$(aws s3api delete-object --bucket "${BUCKET}" --key "${CHAVE}" --version-id "${VERSION_ID}" 2>&1)"
CODIGO=$?
set -e

if [[ ${CODIGO} -eq 0 ]]; then
  echo "[imutabilidade] FALHA CRÍTICA: a credencial conseguiu apagar a versão ${VERSION_ID} do backup!" >&2
  exit 1
fi

echo "[imutabilidade] negação confirmada (código ${CODIGO}): ${SAIDA}"

DELETE_MARKERS="$(aws s3api list-object-versions \
  --bucket "${BUCKET}" \
  --prefix "${CHAVE}" \
  --query "length(DeleteMarkers[?Key=='${CHAVE}' && IsLatest==\`true\`])" \
  --output text)"

VERSAO_AINDA_EXISTE="$(aws s3api list-object-versions \
  --bucket "${BUCKET}" \
  --prefix "${CHAVE}" \
  --query "length(Versions[?Key=='${CHAVE}' && VersionId=='${VERSION_ID}'])" \
  --output text)"

if [[ "${DELETE_MARKERS}" != "0" || "${VERSAO_AINDA_EXISTE}" != "1" ]]; then
  echo "[imutabilidade] FALHA: delete marker recente (${DELETE_MARKERS}) ou versão original ausente (${VERSAO_AINDA_EXISTE})." >&2
  exit 1
fi

echo "[imutabilidade] OK: exclusão da versão negada, sem delete marker recente e versão ${VERSION_ID} preservada."

#!/usr/bin/env bash
set -euo pipefail

# Restauração de backup base criptografado em diretório limpo de dados PostgreSQL,
# com suporte opcional a recuperação pontual (PITR via RECOVERY_TARGET_TIME).
#
# Uso:
#   BACKUP_PASSPHRASE="..." ./restaurar-banco.sh /caminho/base_YYYYMMDDTHHMMSSZ.tar.gz.enc /caminho/pgdata_limpo
#
# Para PITR até um instante específico (UTC):
#   WAL_ARCHIVE_DIR=/caminho/wal RECOVERY_TARGET_TIME="2026-12-21 15:30:00+00" \
#   BACKUP_PASSPHRASE="..." ./restaurar-banco.sh /caminho/base.tar.gz.enc /caminho/pgdata_limpo

: "${BACKUP_PASSPHRASE:?Defina BACKUP_PASSPHRASE no ambiente}"

ARQUIVO_ENC="${1:?Informe o caminho do backup .tar.gz.enc}"
DESTINO_PGDATA="${2:?Informe o diretório limpo de destino para o PGDATA}"

if [[ ! -f "${ARQUIVO_ENC}" ]]; then
  echo "[restauracao] arquivo não encontrado: ${ARQUIVO_ENC}" >&2
  exit 1
fi

if [[ -f "${ARQUIVO_ENC}.sha256" ]]; then
  echo "[restauracao] conferindo integridade SHA-256"
  sha256sum -c "${ARQUIVO_ENC}.sha256"
fi

if [[ -d "${DESTINO_PGDATA}" && -n "$(ls -A "${DESTINO_PGDATA}")" ]]; then
  echo "[restauracao] o diretório de destino precisa estar vazio: ${DESTINO_PGDATA}" >&2
  exit 1
fi

mkdir -p "${DESTINO_PGDATA}"
chmod 700 "${DESTINO_PGDATA}"

echo "[restauracao] decifrando e extraindo backup base"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "${ARQUIVO_ENC}" \
  | tar -xzf - -C "${DESTINO_PGDATA}"

if [[ -n "${RECOVERY_TARGET_TIME:-}" ]]; then
  : "${WAL_ARCHIVE_DIR:?Para PITR, informe WAL_ARCHIVE_DIR com os arquivos WAL}"
  echo "[restauracao] configurando PITR até ${RECOVERY_TARGET_TIME}"
  touch "${DESTINO_PGDATA}/recovery.signal"
  {
    echo "restore_command = 'cp ${WAL_ARCHIVE_DIR}/%f %p'"
    echo "recovery_target_time = '${RECOVERY_TARGET_TIME}'"
    echo "recovery_target_action = 'promote'"
  } >> "${DESTINO_PGDATA}/postgresql.auto.conf"
fi

echo "[restauracao] arquivos prontos em ${DESTINO_PGDATA}. Suba o PostgreSQL isolado e confira contagens por tabela."

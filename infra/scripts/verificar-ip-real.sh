#!/usr/bin/env bash
# Prova que quem acessa o site não consegue escolher o IP que a API enxerga. Rodar no servidor, após cada deploy.
set -euo pipefail

URL_PUBLICA="${1:?uso: verificar-ip-real.sh https://endereco-publico}"
CONTAINER_API="${CONTAINER_API:-yard-flow-api-prod}"
FORJADO="198.51.100.$((RANDOM % 200 + 20))"
EMAIL="verificacao-$RANDOM$RANDOM@exemplo.invalid"
# mesmo resumo que a API grava no log no lugar do e-mail
CONTA="$(printf 'verificacao-ip:%s' "$EMAIL" | sha256sum | cut -c1-12)"

STATUS="$(curl -sS -m 20 -o /dev/null -w '%{http_code}' -X POST "$URL_PUBLICA/api/sessao/login" \
  -H 'content-type: application/json' -H "origin: $URL_PUBLICA" -H "x-forwarded-for: $FORJADO" \
  --data "{\"codigoEmpresa\":\"verificacao-ip\",\"email\":\"$EMAIL\",\"senha\":\"senha-errada-de-verificacao\"}")"
sleep 1

LINHA="$(docker logs --since 1m "$CONTAINER_API" 2>&1 | grep -F "\"conta\":\"$CONTA\"" | tail -1 || true)"
if [ -z "$LINHA" ]; then
  echo "INCONCLUSIVO: o login de teste (HTTP $STATUS) não apareceu no log da API." >&2
  exit 2
fi
IP="$(sed -nE 's/.*"ip":"([^"]*)".*/\1/p' <<<"$LINHA")"
if [ "$IP" = "$FORJADO" ]; then
  echo "FALHA: a API registrou o IP forjado $FORJADO. O proxy de borda não trata o X-Forwarded-For." >&2
  exit 1
fi
echo "OK: o IP forjado não passou. A API registrou $IP: confira se é o IP de onde você fez o teste."

#!/usr/bin/env bash
set -euo pipefail

# Avisos de saúde (agendar a cada 10 minutos na VM do Docker): API e banco, site, backup base, disco e recusas.
# A mensagem e a saída levam só nome da verificação e números: o tópico do ntfy é lido por quem souber o nome.
# Verificação que não conseguiu rodar vira aviso, nunca "tudo bem".
#
# Variável obrigatória:
#   ALERTA_WEBHOOK_URL  - endereço que recebe o aviso em texto puro (tópico do ntfy)
# Variáveis opcionais:
#   BACKUP_DESTINO      - pasta do backup base (a mesma do backup.env); sem ela, o backup sai como não verificado
#   HEARTBEAT_URL       - ping do Healthchecks.io, só com tudo bem
#   ESTADO_DIR          - onde fica a hora do último aviso (padrão: /var/lib/yard-flow-alerta)
#   LIMITE_401, LIMITE_403, LIMITE_429, LIMITE_DISCO, JANELA_MIN - padrões logo abaixo

cd "$(dirname "${BASH_SOURCE[0]}")/../.."
umask 077
ESTADO_DIR="${ESTADO_DIR:-/var/lib/yard-flow-alerta}"
BACKUP_DESTINO="${BACKUP_DESTINO:-}"
HEARTBEAT_URL="${HEARTBEAT_URL:-}"

# aspas, barra invertida ou quebra de linha virariam outra opção na configuração do curl
url_valida() { [[ "$1" =~ ^(https://|http://127\.0\.0\.1[:/])[^[:space:]\"\\]+$ ]]; }

if ! url_valida "${ALERTA_WEBHOOK_URL:-}"; then
  echo "[saude] ALERTA_WEBHOOK_URL ausente ou inválida (use https)." >&2
  exit 1
fi

CHAVES=()
TEXTOS=()
problema() {
  CHAVES+=("$1")
  TEXTOS+=("$2")
}

for padrao in LIMITE_401=50 LIMITE_403=20 LIMITE_429=20 LIMITE_DISCO=80 JANELA_MIN=10; do
  nome="${padrao%%=*}"
  valor="${!nome:-${padrao#*=}}"
  if [[ ! "${valor}" =~ ^[1-9][0-9]{0,4}$ ]] || [[ "${nome}" == LIMITE_DISCO && "${valor}" -gt 100 ]]; then
    problema configuracao "configuração: limite inválido"
    valor="${padrao#*=}"
  fi
  printf -v "${nome}" '%s' "${valor}"
done

# a URL é segredo: vai pela entrada padrão (fora do ps) e o erro do curl, que a repete, é descartado
enviar() {
  local url="$1" codigo
  shift
  url_valida "${url}" || return 1
  codigo="$(printf 'url = "%s"\n' "${url}" |
    curl -q --config - --globoff --silent --max-time 15 --output /dev/null --write-out '%{http_code}' "$@" 2> /dev/null)" || return 1
  [[ "${codigo}" == 2* ]]
}

responde_200() {
  local codigo
  codigo="$(curl -q --silent --noproxy '*' --max-time 10 --output /dev/null --write-out '%{http_code}' \
    "$3" 2> /dev/null)" || true
  [[ "${codigo}" == 200 ]] || problema "$1" "$2: fora (código ${codigo:-000})"
}
responde_200 api API http://127.0.0.1:3000/api/health
responde_200 site site http://127.0.0.1:3001/login

DISCOS=(/ /var/lib/docker)
if [[ -d "${BACKUP_DESTINO}" ]] && recentes="$(timeout -k 5 30 find "${BACKUP_DESTINO}" -maxdepth 1 -type f \
  -name 'base_*.tar.gz.age' -size +0c -mtime -2 2> /dev/null)"; then
  [[ -n "${recentes}" ]] || problema backup "backup base: nenhum com menos de 2 dias"
  DISCOS+=("${BACKUP_DESTINO}")
else
  problema backup_nao_verificado "backup base: não verificado"
fi

if uso="$(timeout -k 5 30 df --output=pcent -- "${DISCOS[@]}" 2> /dev/null | tr -dc '0-9\n' | sort -n | tail -n 1)" &&
  [[ -n "${uso}" ]]; then
  ((uso < LIMITE_DISCO)) || problema disco "disco: ${uso}% em uso (limite ${LIMITE_DISCO}%)"
else
  problema disco_nao_verificado "disco: não verificado"
fi

compose() { timeout -k 5 60 docker compose -f docker-compose.prod.yml "$@" 2> /dev/null; }
contar_recusas() {
  # sem o container, o compose devolve log vazio com sucesso, e isso pareceria zero recusa
  [[ -n "$(compose ps -aq api)" ]] || return 1
  compose logs --no-color --since "${JANELA_MIN}m" api |
    awk '/"evento":"http\.recusado"/ && match($0, /"status":(401|403|429)[,}]/) { n[substr($0, RSTART + 9, 3)]++ }
      END { print n["401"] + 0, n["403"] + 0, n["429"] + 0 }'
}
if contagem="$(contar_recusas)"; then
  read -r n401 n403 n429 <<< "${contagem}"
  for item in "401 ${n401} ${LIMITE_401}" "403 ${n403} ${LIMITE_403}" "429 ${n429} ${LIMITE_429}"; do
    read -r status total limite <<< "${item}"
    ((total <= limite)) ||
      problema "recusas_${status}" "recusas ${status}: ${total} em ${JANELA_MIN} min (limite ${limite})"
  done
else
  problema recusas_nao_verificadas "recusas: não verificado"
fi

if ((${#CHAVES[@]} == 0)); then
  if [[ -n "${HEARTBEAT_URL}" ]] && ! enviar "${HEARTBEAT_URL}"; then
    echo "[saude] tudo bem, mas o ping falhou." >&2
    exit 1
  fi
  echo "[saude] tudo bem"
  exit 0
fi

MENSAGEM="yard-flow"
MARCAS=()
for i in "${!CHAVES[@]}"; do
  echo "[saude] ${TEXTOS[i]}"
  marca="${ESTADO_DIR}/${CHAVES[i]}"
  [[ -z "$(find "${marca}" -mmin -360 2> /dev/null)" ]] || continue
  MENSAGEM+=$'\n'"${TEXTOS[i]}"
  MARCAS+=("${marca}")
done

if ((${#MARCAS[@]} == 0)); then
  echo "[saude] já avisado há menos de 6 h"
  exit 0
fi
if ! enviar "${ALERTA_WEBHOOK_URL}" --header 'Content-Type: text/plain; charset=utf-8' --data-binary "${MENSAGEM}"; then
  echo "[saude] o aviso não foi entregue." >&2
  exit 1
fi
# só marca depois de entregue: aviso perdido é refeito na próxima execução
mkdir -p "${ESTADO_DIR}"
touch -- "${MARCAS[@]}"
echo "[saude] aviso enviado"

# Operação em Produção, Backup e Recuperação

**Status atual:** o sistema opera em **modo local** (sem VPS e sem venda por enquanto). Este guia de produção está **preparado, não validado em nuvem**. Provedor de VPS, TLS externo, bucket imutável e revisão jurídica são gatilhos para quando houver primeiro cliente real.

## 1. Objetivos reais de recuperação (RPO e RTO)

- **RPO no modo local (atual):** **24 horas** (intervalo do backup base diário). O arquivamento de WAL no mesmo disco protege contra erro lógico (PITR), mas não contra perda física do disco.
- **Pré-requisito obrigatório antes de entrar dado real do trabalho:** ativar o agendamento de `infra/scripts/enviar-wal.sh` a cada 5 minutos copiando apenas WALs novos para um **segundo local** (outro disco, Drive montado ou bucket S3), sem sobrescrever. O objetivo futuro de RPO de até 15 minutos **não é garantido** enquanto o envio externo contínuo não estiver ativo e validado.
- **RTO (tempo máximo de restauração):** até **4 horas**, cobrindo subida de ambiente limpo, restauração do backup base com `age`, aplicação de WALs até o ponto desejado e conferência de contagens por tabela.

## 2. Sequência de inicialização em PostgreSQL limpo (sem `init` fixo)

O `docker-compose.prod.yml` não monta `docker/postgres/init` nem roda migrações no boot. Em um banco limpo, executar nesta ordem exata (senhas sempre por variável de ambiente, nunca em `argv`):

```bash
# 1. Aplicar migrações Drizzle (com role admin)
docker compose -f docker-compose.prod.yml run --rm \
  -e DATABASE_URL_MIGRACAO \
  api node dist/db/migrar.js

# 2. Criar roles yard_flow_app e yard_flow_manutencao (depende das tabelas criadas na etapa 1)
docker compose -f docker-compose.prod.yml run --rm \
  -e DATABASE_URL_MIGRACAO -e SENHA_ROLE_APP -e SENHA_ROLE_MANUTENCAO \
  api node dist/db/cli/roles.js
# Repita esta etapa ao atualizar a versão: é ela que ajusta os privilégios de quem já está em produção.

# 3. Provisionar empresa e administrador inicial (imprime senha temporária de 72h uma única vez)
docker compose -f docker-compose.prod.yml run --rm \
  -e DATABASE_URL_MIGRACAO \
  api node dist/db/cli/provisionar-empresa.js \
    --codigo demo --nome "Empresa Demo" --admin-nome "Admin Demo" --admin-email admin@exemplo.local
```

Outras CLIs compiladas disponíveis em `dist/db/cli/`: `suspender-empresa.js`, `reativar-empresa.js`, `redefinir-admin.js`, `faxina-sessoes.js` (usa `DATABASE_URL_MANUTENCAO`), `suporte-dono.js` e `recifrar-cofre.js` (troca da chave do cofre; passo a passo no `SECURITY.md`).

### 2.1. Atualização das imagens

As três imagens são construídas neste servidor, inclusive a do PostgreSQL (`infra/postgres/Dockerfile`: a oficial com pacotes atualizados e `su-exec` no lugar do `gosu`). Ao atualizar a versão ou quando a auditoria semanal reprovar uma imagem:

```bash
docker compose -f docker-compose.prod.yml build --pull --no-cache
docker compose -f docker-compose.prod.yml up -d
```

Sem `--no-cache`, o `apk upgrade` pode vir do cache e a imagem continua com os pacotes antigos. O `up -d` recria os containers: guardar os logs antes, se forem necessários, e contar com uma parada curta do banco.

## 3. Permissões de WAL e verificação de arquivamento

- O serviço `wal-init` ajusta o dono `postgres:postgres` no volume `postgres_wal_archive` antes da subida do `postgres` (`condition: service_completed_successfully`).
- Conferência periódica obrigatória do arquivamento de WAL:

```sql
SELECT archived_count, failed_count, last_archived_wal, last_failed_wal
FROM pg_stat_archiver;
```

`archived_count` deve subir após `SELECT pg_switch_wal();` e `failed_count` deve permanecer `0`.

## 4. Backup autenticado com `age` e envio de WAL

- **Criptografia autenticada (`age`):** gerar o par de chaves com `age-keygen -o chave-privada.txt`. Apenas a **chave pública** (`age1...`) vai para o servidor em `BACKUP_AGE_PUBLIC_KEY`. A **chave privada** fica offline fora do PC/servidor. **Perder a chave privada equivale a perder definitivamente o backup.**
- **Backup base diário:** `infra/scripts/backup-criptografado.sh` gera `base_YYYYMMDDTHHMMSSZ.tar.gz.age` em `BACKUP_DIR` e copia para `BACKUP_DESTINO` (pasta em outro disco ou `s3://`). Sem o backup base no segundo local, os WALs enviados não servem para restaurar.
- **Envio de WAL (a cada 5 min):** `infra/scripts/enviar-wal.sh` comprime, cifra com a mesma `BACKUP_AGE_PUBLIC_KEY` e copia apenas WALs novos (`.gz.age`) para `WAL_DESTINO`, sem sobrescrever. O que já foi enviado no formato antigo (`.age`, sem compressão) continua valendo. Cópias antigas em claro no destino não são apagadas: remover à mão depois de conferir que a versão cifrada existe.
- **Retenção e espaço em disco:** ver a seção 4.1. Sem as variáveis de retenção nada é apagado, e o volume `postgres_wal_archive` cheio para o banco.
- **Restauração com WAL cifrado:** `restaurar-banco.sh` lê os dois formatos de `WAL_ARCHIVE_DIR`, pula o que é anterior ao backup base e grava o resto aberto em `<pgdata>_wal`, com 16 MB por arquivo (até 4,5 GB por dia de WAL). Usar o backup base mais próximo antes do instante desejado. Apagar essa pasta depois de conferir a restauração.
- **`COFRE_CHAVE_V1` e `COFRE_CHAVE_V2`:** guardar uma cópia fora do servidor, separada do backup. O backup sozinho não recupera o segredo do MFA: se a chave for perdida, todos precisam recadastrar o autenticador. Para trocá-la sem recadastro, seguir "Troca da chave do cofre" no `SECURITY.md`. Backup anterior à troca só abre com a V1: mantê-la offline por 31 dias, até o último deles vencer, e colocá-la de volta no ambiente ao restaurar um deles.

### 4.1. Retenção, agendamento e espaço

| Onde | Guarda | Quem apaga |
|---|---|---|
| WAL no servidor | 7 dias, só depois de enviado | `enviar-wal.sh` com `WAL_RETENCAO_DIAS=7` |
| Backup base no servidor (`BACKUP_DIR`) | 7 dias, só se a cópia estiver completa no destino | `backup-criptografado.sh` com `BACKUP_LOCAL_RETENCAO_DIAS=7` |
| Backup base e WAL no destino em pasta | 30 dias | `backup-criptografado.sh` com `BACKUP_RETENCAO_DIAS=30` |
| Backup base e WAL no destino em S3 | 30 e 31 dias | regra de ciclo de vida do bucket |

A limpeza só roda depois de um backup novo pronto e copiado: se o backup parar, os scripts não apagam nenhum backup base. No destino em pasta ficam sempre os WALs desde 1 dia antes do backup base mais antigo.

**Agendamento** (`/etc/cron.d/yard-flow-backup`, como root; as variáveis ficam em `/etc/yard-flow/backup.env`, com permissão `600`):

```cron
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
*/5 * * * * root set -a; . /etc/yard-flow/backup.env; bash /opt/yard-flow/infra/scripts/enviar-wal.sh 2>&1 | logger -t yard-flow-wal
30 3 * * * root set -a; . /etc/yard-flow/backup.env; bash /opt/yard-flow/infra/scripts/backup-criptografado.sh 2>&1 | logger -t yard-flow-backup
```

```bash
# /etc/yard-flow/backup.env
BACKUP_AGE_PUBLIC_KEY=age1...
BACKUP_DIR=/var/backups/yard-flow
BACKUP_DESTINO=/mnt/disco2/yard-flow/base
BACKUP_LOCAL_RETENCAO_DIAS=7
BACKUP_RETENCAO_DIAS=30
WAL_ARCHIVE_DIR=/var/lib/docker/volumes/<projeto>_postgres_wal_archive/_data
WAL_DESTINO=/mnt/disco2/yard-flow/wal
WAL_RETENCAO_DIAS=7
```

**Espaço necessário.** Com `archive_timeout=300`, o PostgreSQL fecha um WAL de 16 MB a cada 5 minutos se houver qualquer escrita: até 288 por dia. Tamanhos medidos no CI (dados fictícios):

| | Um WAL | Por dia (288) | No prazo |
|---|---|---|---|
| No servidor, sem compressão | 16 MB | 4,5 GB | **32 GB** em 7 dias |
| No destino, quase vazio (pouco movimento) | 17 KB | 5 MB | 0,15 GB em 30 dias |
| No destino, todos cheios | 6,2 MB | 1,8 GB | 54 GB em 30 dias |

Mais que um WAL cheio a cada 5 minutos (carga em massa) passa desses valores. Somar os backups base: 8 vezes o tamanho de um no servidor e 31 vezes no destino. Se o envio falhar, o WAL do servidor não é apagado e cresce até 4,5 GB por dia: o alerta de disco precisa dar tempo de agir.

**Alerta de backup parado** (obrigatório, sobretudo em S3): avisar quando não houver backup base com menos de 2 dias. Em pasta, `verificar-saude.sh` faz isso (seção 4.2). Em S3 o script não cobre: conferir à mão com `aws s3 ls`.

**Ciclo de vida no S3** (preparado, não validado em nuvem). O script não apaga nada em `s3://`, para que a credencial do servidor não precise dessa permissão. No bucket versionado, com Object Lock de no máximo 30 dias:

```json
{
  "Rules": [
    { "ID": "base-30-dias", "Status": "Enabled", "Filter": { "Prefix": "yard-flow/base/" },
      "Expiration": { "Days": 30 }, "NoncurrentVersionExpiration": { "NoncurrentDays": 1 } },
    { "ID": "wal-31-dias", "Status": "Enabled", "Filter": { "Prefix": "yard-flow/wal/" },
      "Expiration": { "Days": 31 }, "NoncurrentVersionExpiration": { "NoncurrentDays": 1 } }
  ]
}
```

O WAL dura 1 dia a mais para o backup base mais antigo continuar restaurável. **Limite conhecido:** essa regra não preserva o último backup. Se o backup parar por 30 dias, o S3 apaga todos; por isso o alerta acima é obrigatório.

### 4.2. Avisos de saúde

`infra/scripts/verificar-saude.sh` roda na VM do Docker e avisa no celular pelo ntfy. **Agendar só antes de entrar dado real**, junto do `enviar-wal.sh`. Até lá nada avisa sozinho.

| Verificação | Avisa quando |
|---|---|
| API e banco | `/api/health` não responde 200 |
| Site | `/login` na porta 3001 não responde 200 |
| Backup base, em pasta | nenhum arquivo com menos de 2 dias em `BACKUP_DESTINO` |
| Disco (`/`, `/var/lib/docker` e `BACKUP_DESTINO`) | o mais cheio chega a 80% |
| Recusas nos últimos 10 minutos | mais de 50 respostas `401`, 20 `403` ou 20 `429` |

Verificação que não conseguiu rodar também vira aviso ("não verificado"). O mesmo aviso só se repete depois de 6 horas, mesmo que o problema tenha sumido e voltado nesse intervalo.

```bash
# /etc/yard-flow/alerta.env (dono root, permissão 600)
ALERTA_WEBHOOK_URL=https://ntfy.sh/<nome longo e aleatório>
BACKUP_DESTINO=/mnt/disco2/yard-flow/base
# opcional: ping do Healthchecks.io, só com tudo bem
HEARTBEAT_URL=
LIMITE_401=50
LIMITE_403=20
LIMITE_429=20
LIMITE_DISCO=80
```

- Quem souber o nome do tópico no ntfy.sh lê as mensagens. Gerar com `openssl rand -hex 16`. A mensagem só leva o nome da verificação e números.
- Sem `HEARTBEAT_URL`, VM parada ou ntfy fora do ar não avisam ninguém. Com ela, desligar a VM de propósito também gera aviso no Healthchecks.io.

Antes de agendar, provar que o aviso chega ao celular (o limite de 1% força o aviso de disco, e a pasta temporária não silencia o aviso real):

```bash
sudo bash -c 'set -a; . /etc/yard-flow/alerta.env; LIMITE_DISCO=1 ESTADO_DIR=$(mktemp -d) bash /opt/yard-flow/infra/scripts/verificar-saude.sh'
```

Linha para `/etc/cron.d/yard-flow-alerta`:

```cron
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
*/10 * * * * root set -a; . /etc/yard-flow/alerta.env; bash /opt/yard-flow/infra/scripts/verificar-saude.sh 2>&1 | logger -t yard-flow-saude
```

Ao agendar, remover o item correspondente dos riscos aceitos no `SECURITY.md`.

## 5. Requisitos de nuvem (gatilho: primeiro cliente real)

- VPS em São Paulo, TLS obrigatório na borda (proxy reverso ou Tailscale HTTPS) com `COOKIE_SECURE=true` e `APP_PUBLIC_ORIGIN` obrigatória no boot do frontend.
- `CONTATO_PRIVACIDADE_EMAIL` e `FORO_COMARCA` (ex.: `Cidade Exemplo/UF`) são obrigatórias no Compose e aparecem em `/privacidade` e `/termos`.
- `TRUST_PROXY` com o número inteiro exato de saltos confiáveis (nunca `true`; desligado sem proxy).
- O BFF usa só o **último** item de `X-Forwarded-For` como IP do cliente. Deve haver exatamente um proxy na frente dele, que acrescente ou sobrescreva esse cabeçalho com o IP da conexão (Caddy, Nginx com `$proxy_add_x_forwarded_for` ou Tailscale). Com outro proxy ou CDN antes, configurar o de borda para repassar o IP real. Provar no servidor, após cada deploy: `bash infra/scripts/verificar-ip-real.sh https://endereco-publico` (sai com 1 se o IP forjado chegou à API e com 2 se não deu para concluir).
- PostgreSQL restrito a `127.0.0.1:5432` e role `yard_flow_app` validada no boot (API recusa subir em produção com superusuário ou `BYPASSRLS`).
- Monitoramento externo de `/api/health` e disco com notificação no celular.
- **Scripts de S3 (`enviar-wal.sh` em modo `s3://` e `testar-imutabilidade-backup.sh`):** **preparados, não validados em nuvem** (sem bucket S3 contratado no momento). Validar ao vivo antes da entrada do primeiro cliente.

## 6. Rollback, restauração em banco limpo, PITR e restauração isolada

- **Rollback:** manter imagem anterior pronta e reverter a tag; se houver migração incompatível, restaurar via PITR.
- **Banco limpo / PITR:** executar `BACKUP_AGE_IDENTITY_FILE=... infra/scripts/restaurar-banco.sh <arquivo.tar.gz.age> <pgdata_limpo>` (informando `WAL_ARCHIVE_DIR` e `RECOVERY_TARGET_TIME` para PITR), subir PostgreSQL isolado e conferir contagem por tabela (`empresas`, `usuarios`, `cacambas`, `movimentacoes`, `programacoes`, `auditoria`).
- **Dono dos arquivos:** antes de subir o PostgreSQL, rodar `chown -R 70:70 <pgdata_limpo> <pgdata_limpo>_wal` (usuário `postgres` da imagem `yard-flow-postgres:16`) e montar as duas pastas no container com o mesmo caminho do host, porque o `restore_command` guarda esse caminho.
- **Ensaio automático:** o job `recuperacao` do CI sobe este compose em banco limpo, faz o backup cifrado, envia os WALs nos dois formatos, restaura até um instante e compara a contagem de todas as tabelas, com dados fictícios. Também testa a limpeza do que venceu. Não cobre TLS, S3 nem o tempo de restauração com volume real.
- **Uma única empresa (isolada):** restaurar em banco isolado, exportar apenas os registros da `tenant_id` alvo respeitando chaves estrangeiras compostas `(tenant_id, id)` e conferir integridade antes de importar.

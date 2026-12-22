# Operação em Produção, Backup e Recuperação

**Status atual:** o sistema opera em **modo local** (sem VPS e sem venda por enquanto). Este guia de produção está **preparado, não validado em nuvem**. Provedor de VPS, TLS externo, bucket imutável e revisão jurídica são gatilhos para quando houver primeiro cliente real.

## 1. Objetivos reais de recuperação (RPO e RTO)

- **RPO no modo local (atual):** **24 horas** (intervalo do backup base diário). O arquivamento de WAL no mesmo disco protege contra erro lógico (PITR), mas não contra perda física do disco.
- **Pré-requisito obrigatório antes de entrar dado real do trabalho:** ativar o agendamento de `infra/scripts/enviar-wal.sh` a cada 5 minutos copiando apenas WALs novos para um **segundo local** (outro disco, Drive montado ou bucket S3), sem apagar nem sobrescrever. O objetivo futuro de RPO de até 15 minutos **não é garantido** enquanto o envio externo contínuo não estiver ativo e validado.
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

Outras CLIs compiladas disponíveis em `dist/db/cli/`: `suspender-empresa.js`, `reativar-empresa.js`, `redefinir-admin.js`, `faxina-sessoes.js` (usa `DATABASE_URL_MANUTENCAO`) e `suporte-dono.js`.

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
- **Backup base diário:** `infra/scripts/backup-criptografado.sh` gera `base_YYYYMMDDTHHMMSSZ.tar.gz.age` com `pg_basebackup | age -r`.
- **Envio de WAL (a cada 5 min):** `infra/scripts/enviar-wal.sh` cifra com a mesma `BACKUP_AGE_PUBLIC_KEY` e copia apenas WALs novos (`.age`) para `WAL_DESTINO`, sem sobrescrever. Cópias antigas em claro no destino não são apagadas: remover à mão depois de conferir que a versão `.age` existe.
- **Espaço em disco:** com `WAL_RETENCAO_DIAS=7`, o envio apaga do diretório local só os WALs já presentes no destino e com mais de 7 dias. Sem essa variável, o volume `postgres_wal_archive` cresce sem limite e pode parar o banco.
- **Restauração com WAL cifrado:** `restaurar-banco.sh` decifra os `.age` de `WAL_ARCHIVE_DIR` para `<pgdata>_wal`. Apagar essa pasta depois de conferir a restauração.
- **`COFRE_CHAVE_V1`:** guardar uma cópia fora do servidor, separada do backup. O backup sozinho não recupera o segredo do MFA: se a chave for perdida ou trocada, todos precisam recadastrar o autenticador.

## 5. Requisitos de nuvem (gatilho: primeiro cliente real)

- VPS em São Paulo, TLS obrigatório na borda (proxy reverso ou Tailscale HTTPS) com `COOKIE_SECURE=true` e `APP_PUBLIC_ORIGIN` obrigatória no boot do frontend.
- `CONTATO_PRIVACIDADE_EMAIL` e `FORO_COMARCA` (ex.: `Cidade Exemplo/UF`) são obrigatórias no Compose e aparecem em `/privacidade` e `/termos`.
- `TRUST_PROXY` com o número inteiro exato de saltos confiáveis (nunca `true`; desligado sem proxy).
- O BFF usa só o **último** item de `X-Forwarded-For` como IP do cliente. Deve haver exatamente um proxy na frente dele, que acrescente ou sobrescreva esse cabeçalho com o IP da conexão (Caddy, Nginx com `$proxy_add_x_forwarded_for` ou Tailscale). Com outro proxy ou CDN antes, configurar o de borda para repassar o IP real.
- PostgreSQL restrito a `127.0.0.1:5432` e role `yard_flow_app` validada no boot (API recusa subir em produção com superusuário ou `BYPASSRLS`).
- Monitoramento externo de `/api/health` e disco com notificação no celular.
- **Scripts de S3 (`enviar-wal.sh` em modo `s3://` e `testar-imutabilidade-backup.sh`):** **preparados, não validados em nuvem** (sem bucket S3 contratado no momento). Validar ao vivo antes da entrada do primeiro cliente.

## 6. Rollback, restauração em banco limpo, PITR e restauração isolada

- **Rollback:** manter imagem anterior pronta e reverter a tag; se houver migração incompatível, restaurar via PITR.
- **Banco limpo / PITR:** executar `BACKUP_AGE_IDENTITY_FILE=... infra/scripts/restaurar-banco.sh <arquivo.tar.gz.age> <pgdata_limpo>` (informando `WAL_ARCHIVE_DIR` e `RECOVERY_TARGET_TIME` para PITR), subir PostgreSQL isolado e conferir contagem por tabela (`empresas`, `usuarios`, `cacambas`, `movimentacoes`, `programacoes`, `auditoria`).
- **Dono dos arquivos:** antes de subir o PostgreSQL, rodar `chown -R 70:70 <pgdata_limpo> <pgdata_limpo>_wal` (usuário `postgres` da imagem `postgres:16-alpine`) e montar as duas pastas no container com o mesmo caminho do host, porque o `restore_command` guarda esse caminho.
- **Ensaio automático:** o job `recuperacao` do CI sobe este compose em banco limpo, faz o backup cifrado, envia os WALs, restaura até um instante e compara a contagem de todas as tabelas, com dados fictícios. Não cobre TLS, S3 nem o tempo de restauração com volume real.
- **Uma única empresa (isolada):** restaurar em banco isolado, exportar apenas os registros da `tenant_id` alvo respeitando chaves estrangeiras compostas `(tenant_id, id)` e conferir integridade antes de importar.

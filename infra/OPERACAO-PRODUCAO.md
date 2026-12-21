# Operação em Produção, Backup e Recuperação

Guia operacional agnóstico de provedor para sair do ambiente local antes da entrada do primeiro cliente real.

## 1. Objetivos de recuperação (RPO e RTO)

- **RPO (perda máxima tolerada):** até **15 minutos**, garantido pelo arquivamento contínuo de WAL (`archive_mode=on`, `archive_timeout=300`) somado ao backup base diário criptografado.
- **RTO (tempo máximo de restauração):** até **4 horas**, cobrindo provisionamento de nova VPS em São Paulo, restauração do backup base, aplicação de WALs até o ponto desejado, conferência de contagens por tabela e reativação do tráfego HTTPS.

## 2. Requisitos mínimos da infraestrutura

- **Região:** VPS em São Paulo (provedor e bucket da segunda cópia escolhidos antes da entrada do primeiro cliente).
- **TLS obrigatório:** proxy reverso (Caddy/Nginx) ou Tailscale servindo HTTPS na borda, com `COOKIE_SECURE=true` no frontend (`__Host-` ativo).
- **`TRUST_PROXY`:** configurar com o número inteiro exato de saltos confiáveis até a API (nunca `true`). Sem proxy na frente, usar `0`. Quando o navegador fala com o proxy reverso e este fala com o BFF Next.js, configurar o salto exato e garantir que o proxy sobrescreva `X-Forwarded-For`.
- **Banco fechado:** PostgreSQL escutando exclusivamente em `127.0.0.1:5432` (conforme `docker-compose.prod.yml`), nunca exposto na internet.
- **Segredos fora do repositório:** injetados via arquivo de ambiente restrito (`chmod 600`) fora do Git ou gerenciador de segredos do provedor.
- **Migrações explícitas:** nenhum container executa `db:migrate` no boot. Toda migração roda manualmente com o usuário de migração antes da subida da nova versão.

## 3. Backup base, WAL e segunda cópia imutável

- **Diário:** agendar `infra/scripts/backup-criptografado.sh` via cron/systemd timer com `BACKUP_PASSPHRASE` fora do repositório e `BACKUP_S3_URI` apontando para bucket externo com política de retenção/imutabilidade.
- **Credencial da VPS:** deve ter apenas permissão de escrita (`s3:PutObject`, `s3:ListBucket`) no bucket de backup, sem `s3:DeleteObject` nem `s3:DeleteObjectVersion`.
- **Faxina de sessões:** agendar `backend/src/db/faxina-sessoes.ts` com a role dedicada `yard_flow_manutencao` (restrita por RLS a sessões revogadas/expiradas há mais de 30 dias).

## 4. Monitoramento externo e alertas no celular

- Configurar checagem externa de disponibilidade em `GET /api/health` (intervalo de 1 a 5 minutos) com notificação push no celular em caso de falha consecutiva.
- Configurar alerta de uso de disco (> 80%) na VPS e alerta de ausência de backup diário com notificação no celular.

## 5. Procedimento de rollback

1. Parar o tráfego de escrita ou manter a imagem anterior pronta (`docker compose -f docker-compose.prod.yml up -d --no-build`).
2. Reverter a tag da imagem de `api` e `web` para a versão anterior estável.
3. Validar `GET /api/health` e login de fumaça na empresa vitrine (empresa 0).
4. Se a release incluiu migração de banco incompatível, restaurar o backup anterior via PITR em vez de editar tabelas manualmente em produção.

## 6. Restauração em banco limpo, PITR e restauração de uma empresa só

### 6.1 Banco limpo e PITR

1. Executar `infra/scripts/restaurar-banco.sh <arquivo.tar.gz.enc> <pgdata_limpo>`.
2. Para PITR, informar `WAL_ARCHIVE_DIR` e `RECOVERY_TARGET_TIME` (UTC) antes da alteração indesejada.
3. Subir um container PostgreSQL isolado apontando para `<pgdata_limpo>` e conferir a contagem por tabela (`empresas`, `usuarios`, `cacambas`, `movimentacoes`, `programacoes`, `auditoria`).

### 6.2 Restauração de uma única empresa (isolada)

1. Restaurar o backup (ou PITR) em um banco **isolado**, nunca direto sobre o banco de produção.
2. Exportar apenas os registros da `tenant_id` alvo (respeitando ordem das chaves estrangeiras compostas `(tenant_id, id)`).
3. Validar contagens e integridade referencial no ambiente isolado antes de qualquer importação controlada.

## 7. Testes ao vivo obrigatórios antes do primeiro cliente

Executar e registrar evidência assim que a VPS e o bucket externo forem contratados:

1. **Teste negativo de imutabilidade:** rodar `infra/scripts/testar-imutabilidade-backup.sh <uri_s3>` com a credencial da VPS e comprovar `AccessDenied` + objeto intacto.
2. **Teste de restauração em banco limpo:** restaurar o último backup diário em banco vazio e conferir a contagem de linhas de todas as tabelas de negócio.
3. **Teste de restauração pontual (PITR):** simular uma alteração controlada em banco de teste com WAL ativo, restaurar para o minuto anterior usando `RECOVERY_TARGET_TIME` e comprovar que o estado anterior voltou íntegro.

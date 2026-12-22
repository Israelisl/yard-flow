# Política e Arquitetura de Segurança do Yard Flow

Este documento descreve os controles de segurança aplicados no backend (`yard-flow-api`) e no frontend (`yard-flow-web`), bem como o procedimento padrão de resposta a incidentes.

## Controles na API (`backend/`)

- **Isolamento multi-tenant com defesa em profundidade:**
  - Todas as tabelas de negócio possuem `tenant_id`, chaves únicas compostas por empresa, chaves estrangeiras compostas `(tenant_id, id)` e `ENABLE` + `FORCE ROW LEVEL SECURITY` no PostgreSQL.
  - A role de runtime (`yard_flow_app`) não é superusuário, não cria objetos e não possui `BYPASSRLS`; em produção, a API verifica `rolsuper` e `rolbypassrls` no boot e recusa iniciar se a role ignorar RLS.
  - O `DatabaseModule` não usa `@Global()` e não exporta `DRIZZLE` nem `PG_POOL`; todo módulo de negócio acessa o banco exclusivamente via `TenantDbService`, que aplica `set_config('app.tenant_id', $1, true)` dentro de cada transação (verificado por teste estático no CI).
- **Sessões revogáveis, MFA e onboarding:**
  - Contrato de token `<tenant_uuid>.<segredo_base64url>` (80 caracteres exatos) validado por parser estrito antes de consultar o banco, salvo apenas em hash `SHA-256` na tabela `sessoes`.
  - Expiração por inatividade (2h, com `ultimo_acesso_em` atualizado no máximo 1x/min), expiração absoluta (12h), conferência de empresa ativa a cada requisição, revogação total na troca/reset de senha e faxina em lotes via role dedicada `yard_flow_manutencao` (restrita por RLS a registros com mais de 30 dias).
  - Senha temporária de 72h (hash bcrypt, exibida uma única vez) com troca obrigatória no primeiro acesso; verificação de senhas vazadas por k-anonymity (prefixo de 5 chars do SHA-1 com `Add-Padding`, fail-open auditado quando o serviço externo está indisponível); MFA TOTP (RFC 6238) obrigatório para `ADMIN` com códigos de recuperação de uso único, proteção contra replay e bloqueio após 5 falhas; reautenticação recente exigida em ações sensíveis.
  - Perfis estáveis (`ADMIN`, `CONTROLE`, `LOGISTICA`, `AUDITOR`); rótulos são apenas cosméticos. `AUDITOR` recebe pseudônimo estável de motorista por empresa via helper único no backend (API, `.xlsx` e chat), salvo liberação auditada pelo `ADMIN`. Sem essa liberação, a observação aparece ao `AUDITOR` como texto oculto. Na justificativa e no motivo da trilha, que ele precisa ler para auditar, são ocultados o nome completo, o nome ou sobrenome sozinho e os apelidos cadastrados pelo `ADMIN`; a trilha registra só a quantidade de apelidos. Limite conhecido: apelido não cadastrado continua visível na justificativa e no motivo.
- **Auditoria e logs estruturados:**
  - Tabela `auditoria` somente de acréscimo (role de runtime possui apenas `SELECT, INSERT`, sem `UPDATE` nem `DELETE`), protegida por `FORCE RLS`. Nas demais tabelas, a role de runtime só tem `DELETE` nos cadastros excluíveis e em `tentativas_login`.
  - Logs estruturados com `X-Request-Id`, retenção operacional de 90 dias e redação automática de senhas, senhas temporárias, tokens, cookies e e-mails em claro. Toda requisição recusada (`400` a `503`) gera a linha `http.recusado` com status, rota, IP, usuário, empresa e código; toda exportação `.xlsx` grava `RELATORIO_EXPORTADO` na `auditoria`.
- **Força bruta, validação e integrações:**
  - Rate limit por empresa nas rotas autenticadas (`TenantThrottlerGuard`), limitador de falhas `401` de sessão por IP antes do banco, no login, 5 falhas por minuto por IP, bloqueio progressivo persistido por `(empresa, e-mail, IP)` após 5 falhas e por `(empresa, e-mail)` após 20 falhas somadas de qualquer origem (este não alcança IP de onde a pessoa já entrou, para que terceiros não a tranquem para fora) e `TRUST_PROXY` aceitando apenas número inteiro explícito de saltos (nunca `true`).
  - Navegador em que a conta já entrou recebe um comprovante assinado (HMAC derivado de `COFRE_CHAVE_V1`, 180 dias, cookie `HttpOnly` `yard_flow_dispositivo`, com prefixo `__Host-` em HTTPS). Ele não autentica: só dá contagem de falhas e cota próprias, para que tentativas de terceiros não bloqueiem a pessoa. Senha no formato temporário (96 bits sorteados) não passa pelo bloqueio por falhas, só pelo teto de 30 logins por minuto, então redefinir a senha libera quem está em aparelho novo. Limite conhecido: durante um ataque, quem entra com a própria senha em aparelho nunca usado pode esperar até 15 minutos se a conta for o alvo, ou até 1 minuto se o atacante só estiver na mesma rede.
  - `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`), payload máximo de `100kb`, remoção de Unicode invisível/BiDi, exportação `.xlsx` síncrona em memória com anti *Formula Injection* e teto de linhas por empresa, cofre AES-256-GCM com AAD por empresa e IV de 96 bits para credenciais do espelho Google Sheets com fila `FOR UPDATE SKIP LOCKED`, e chat somente leitura com catálogo fechado de 9 consultas.

## Controles no Frontend (`frontend/`)

- **Sessão via BFF (`HttpOnly` + `__Host-`):** o token de sessão nunca é exposto ao JavaScript do navegador; fica em cookie `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` e prefixo `__Host-` em HTTPS/produção (`COOKIE_SECURE=true` para Tailscale HTTPS).
- **CSRF completo e anti-cache:** todas as mutações no BFF (`POST`, `PATCH`, `PUT`, `DELETE`) exigem `Origin` ou `Referer` idêntico a `APP_PUBLIC_ORIGIN` (obrigatória no boot em produção; nunca deriva de `Host`/`X-Forwarded-Host`), recusam `Origin: null` e exigem `Sec-Fetch-Site: same-origin`. Todas as respostas autenticadas e downloads `.xlsx` enviam `Cache-Control: private, no-store` e `Vary: Cookie`.
- **Proxy com allowlist e CSP:** `/api/proxy/[...caminho]` aceita apenas prefixos autorizados, bloqueia *path traversal* e repassa o IP real do cliente; `Content-Security-Policy` sem `unsafe-eval` em produção, `X-Frame-Options: DENY` `Strict-Transport-Security` em produção e proteção anti Open Redirect. Corpo acima de 100 KB é recusado (`413`) antes de ser lido por inteiro, e a API tem 30 s para responder.

## CI e gestão de segredos

- Segredos ficam apenas em `.env` locais (ignorados pelo Git) ou secrets do ambiente de deploy.
- O CI executa `npm audit --omit=dev --audit-level=high`, `gitleaks` em todo o histórico, CodeQL (`javascript-typescript` e `actions`), cobertura mínima de 85% em branches e testes de integração executados com a role de runtime (`yard_flow_app`) e manutenção (`yard_flow_manutencao`).

## Playbook de resposta a incidentes

Fluxo padrão em 6 passos cobrindo: **segredo vazado no Git**, **entrada maliciosa ou abuso de conta**, **suspeita de vazamento entre empresas** e **indisponibilidade ou corrupção do banco**:

1. **Detecção:** identificar via alertas do CI (`gitleaks`, CodeQL, `npm audit`), logs estruturados (`requestId`, picos de `401`/`403`/`429`), tabela `auditoria` ou falha de `/api/health`.
2. **Contenção imediata:**
   - *Segredo no Git:* revogar e rotacionar imediatamente a credencial/chave exposta (`COFRE_CHAVE_V1`, senha de banco, webhook) antes de limpar histórico; revalidar com `gitleaks detect`.
   - *Entrada maliciosa ou abuso de conta:* bloquear origem no proxy reverso, verificar se o payload foi barrado por `ValidationPipe`/guarda de consulta e revogar sessões suspeitas.
   - *Suspeita de vazamento entre empresas:* suspender imediatamente a empresa afetada via `suspenderEmpresaDono` (bloqueia login, revoga sessões abertas, pausa fila do espelho e grava auditoria) e preservar logs pelo `requestId`.
   - *Banco comprometido:* revogar privilégios da role afetada e isolar a instância.
3. **Erradicação:** corrigir a causa raiz (regra de negócio, política RLS, filtro de consulta ou dependência) e adicionar teste negativo de regressão sob `yard_flow_app`.
4. **Recuperação:** publicar nova build após todos os checks do CI verdes; se envolver restauração de banco, seguir o procedimento documentado de restauração isolada (PITR) conferindo contagens por tabela antes de religar o tráfego.
5. **Comunicação:** notificar o administrador da empresa afetada (troca de senha, reconfiguração de MFA ou reativação) e, havendo incidente de dado pessoal com risco relevante, cumprir o art. 48 da LGPD.
6. **Pós-incidente:** registrar causa raiz, janela de impacto, evidência de auditoria e teste automatizado que impeça recorrência.

## Reporte de vulnerabilidades

Para reportar falhas de segurança, abra um canal privado com o mantenedor antes de divulgar detalhes publicamente.

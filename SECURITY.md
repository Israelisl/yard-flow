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
  - Perfis estáveis (`ADMIN`, `CONTROLE`, `LOGISTICA`, `AUDITOR`); rótulos são apenas cosméticos. `AUDITOR` recebe pseudônimo estável de motorista por empresa via helper único no backend (API, `.xlsx` e chat), salvo liberação auditada pelo `ADMIN`. Sem essa liberação, observação, justificativa e motivo da trilha aparecem ao `AUDITOR` como texto oculto, porque nenhum filtro reconhece um apelido em texto livre.
- **Auditoria e logs estruturados:**
  - Tabela `auditoria` somente de acréscimo (role de runtime possui apenas `SELECT, INSERT`, sem `UPDATE` nem `DELETE`), protegida por `FORCE RLS`. Nas demais tabelas, a role de runtime só tem `DELETE` nos cadastros excluíveis e em `tentativas_login`.
  - Logs estruturados com `X-Request-Id` e redação automática de senhas, senhas temporárias, tokens, cookies e e-mails em claro. Toda requisição recusada (`400` a `503`) gera a linha `http.recusado` com status, rota, IP, usuário, empresa e código; toda exportação `.xlsx` grava `RELATORIO_EXPORTADO` na `auditoria`.
- **Força bruta, validação e integrações:**
  - Rate limit por empresa nas rotas autenticadas (`TenantThrottlerGuard`), limitador de falhas `401` de sessão por IP antes do banco, no login, 5 falhas por minuto por IP, bloqueio progressivo persistido por `(empresa, e-mail, IP)` após 5 falhas e por `(empresa, e-mail)` após 20 falhas somadas de qualquer origem (este não alcança IP de onde a pessoa já entrou, para que terceiros não a tranquem para fora) e `TRUST_PROXY` aceitando apenas número inteiro explícito de saltos (nunca `true`).
  - Navegador em que a conta já entrou recebe um comprovante assinado (HMAC derivado da chave mais nova do cofre, 180 dias, cookie `HttpOnly` `yard_flow_dispositivo`, com prefixo `__Host-` em HTTPS). Ele não autentica: só dá contagem de falhas e cota próprias, para que tentativas de terceiros não bloqueiem a pessoa. Senha no formato temporário (96 bits sorteados) não passa pelo bloqueio por falhas, só pelo teto de 30 logins por minuto, então redefinir a senha libera quem está em aparelho novo. Limite conhecido: durante um ataque, quem entra com a própria senha em aparelho nunca usado pode esperar até 15 minutos se a conta for o alvo, ou até 1 minuto se o atacante só estiver na mesma rede.
  - `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`), payload máximo de `100kb`, remoção de Unicode invisível/BiDi, exportação `.xlsx` síncrona em memória com anti *Formula Injection* e teto de linhas por empresa, cofre AES-256-GCM com AAD por empresa e IV de 96 bits para credenciais do espelho Google Sheets com fila `FOR UPDATE SKIP LOCKED` (essa integração por empresa **ainda não está em uso**: nenhum fluxo a configura, preenche ou consome), e chat somente leitura com catálogo fechado de 9 consultas.

## Controles no Frontend (`frontend/`)

- **Sessão via BFF (`HttpOnly` + `__Host-`):** o token de sessão nunca é exposto ao JavaScript do navegador; fica em cookie `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` e prefixo `__Host-` em HTTPS/produção (`COOKIE_SECURE=true` para Tailscale HTTPS).
- **CSRF completo e anti-cache:** todas as mutações no BFF (`POST`, `PATCH`, `PUT`, `DELETE`) exigem `Origin` ou `Referer` idêntico a `APP_PUBLIC_ORIGIN` (obrigatória no boot em produção; nunca deriva de `Host`/`X-Forwarded-Host`), recusam `Origin: null` e exigem `Sec-Fetch-Site: same-origin`. Todas as respostas autenticadas e downloads `.xlsx` enviam `Cache-Control: private, no-store` e `Vary: Cookie`.
- **Proxy com allowlist e CSP:** `/api/proxy/[...caminho]` aceita apenas prefixos autorizados, bloqueia *path traversal* e repassa o IP real do cliente; `Content-Security-Policy` em produção sem `unsafe-eval` e, em scripts, sem `unsafe-inline`: cada página recebe um nonce por pedido (`frontend/src/proxy.ts`), e a API e os arquivos estáticos, uma política fixa; `X-Frame-Options: DENY` `Strict-Transport-Security` em produção e proteção anti Open Redirect. Corpo acima de 100 KB é recusado (`413`) antes de ser lido por inteiro, e a API tem 30 s para responder.

## Modelo de ameaças

Quem fechar um risco aceito remove o item daqui no mesmo PR e acrescenta o controle e o teste à tabela.

**Ativos:** dados de cada empresa, dados pessoais de usuários e motoristas, sessões, segredos de MFA, chave do cofre, backups e trilha de auditoria.

**Atores:** anônimo na internet, usuário de outra empresa, usuário com perfil menor, `ADMIN` comprometido, dono da plataforma (acesso às CLIs e ao servidor), quem obtém o backup ou o servidor e dependência maliciosa.

**Entradas não confiáveis:** corpo, query, cookies, `X-Forwarded-For`, pergunta do chat, CSV de importação e respostas do Apps Script e da consulta de senha vazada.

| Ameaça | Controle | Teste |
|---|---|---|
| Ler ou gravar dado de outra empresa | RLS forçada, `TenantDbService` e recusa de iniciar com role que ignora RLS | `backend/src/db/rls-isolamento.int.spec.ts`, `backend/src/db/boot-rls.int.spec.ts`, `backend/src/common/invariantes/multi-tenant.invariante.spec.ts` |
| Usuário fazer o que o perfil não permite | `PerfisGuard` global e perfis declarados em toda rota que altera dados, exceto as de conta (login, senha e MFA), suporte e chat, abertas a qualquer perfil | `backend/src/modules/auth/perfis.guard.spec.ts`, `backend/src/common/invariantes/multi-tenant.invariante.spec.ts`, `backend/src/modules/movimentacoes/movimentacoes.estorno.http.int.spec.ts` |
| Lançamento falso ou alterado por usuário legítimo | movimentação não é editada nem apagada (só o número da NF da venda muda: preenchido uma única vez e, depois, corrigido por `ADMIN` ou `CONTROLE` com justificativa, com o número antigo na auditoria), correção por estorno com justificativa, e divergência de NF acima da tolerância bloqueia a venda até a correção | `backend/src/modules/movimentacoes/movimentacoes.estorno.service.int.spec.ts`, `backend/src/modules/movimentacoes/movimentacoes.correcao-nf.http.int.spec.ts`, `backend/src/modules/movimentacoes/movimentacoes.venda-coleta.http.int.spec.ts` (venda recusada), `backend/src/modules/movimentacoes/movimentacoes.nf-venda.http.int.spec.ts` (NF preenchida uma única vez; correção só com perfil e justificativa) |
| Força bruta e troca de IP | bloqueio progressivo por conta e limite por IP | `backend/src/modules/auth/auth.multitenant.http.int.spec.ts`, `backend/src/modules/auth/sessoes.int.spec.ts` |
| Burlar ou repetir o MFA | TOTP sem replay e bloqueio após 5 falhas | `backend/src/modules/auth/onboarding-mfa.int.spec.ts`, `backend/src/modules/auth/mfa-totp.spec.ts` |
| CSRF e desvio pelo BFF | origem exata e allowlist de rotas | `frontend/src/lib/csrf.spec.ts`, `frontend/src/lib/proxy-allowlist.spec.ts` |
| Injeção (SQL, HTML, planilha, chat) | consultas parametrizadas, escape e catálogo fechado | `backend/src/modules/cacambas/cacambas.sqli.int.spec.ts`, `frontend/src/lib/xss-e-permissoes.spec.ts`, `backend/src/modules/relatorios/xlsx.spec.ts`, `backend/src/modules/consulta-ia/consulta-ia.guard.spec.ts` |
| Script injetado na página (XSS) | escape do React e CSP com nonce por pedido, sem `'unsafe-inline'` em `script-src` | `frontend/src/lib/security-headers.spec.ts`, `frontend/src/lib/xss-e-permissoes.spec.ts`, `frontend/e2e/fluxos.e2e.ts` |
| Apagar rastros pela aplicação | auditoria só de acréscimo para a role de runtime | `backend/src/modules/auditoria/auditoria.int.spec.ts` |
| Copiar segredo cifrado entre empresas ou usuários | AES-GCM com AAD da empresa e, no MFA, também do usuário | `backend/src/modules/integracoes/sheets/cofre-cripto.spec.ts` (empresa), `backend/src/modules/auth/mfa-totp.spec.ts` (usuário) |
| Chave do cofre que precisa ser trocada | troca em transação única, com releitura pela chave nova antes do commit e conferência antes de retirar a antiga | `backend/src/db/cli/cli-banco.int.spec.ts`, `backend/src/config/env.validation.spec.ts` |
| Perda de dados | backup base, WAL e restauração até um instante | job `recuperacao` do CI |
| Backup roubado | cifra `age`, com a chave privada fora do servidor (procedimento do guia de operação, sem teste) | `backend/src/db/infra-producao.spec.ts`, job `recuperacao` do CI |
| Dependência maliciosa ou vulnerável | lockfile com `npm ci`, actions fixadas por SHA, `npm audit` e varredura semanal das imagens | `backend/src/db/infra-producao.spec.ts` (`npm ci` nas imagens, SHA e checksum do Trivy), jobs `backend` e `frontend` do CI, `auditoria.yml` |

**Limite dos lançamentos:** o sistema registra quem lançou, mas não detecta peso bruto digitado errado se ele ficar dentro da tolerância. A comparação com a NF acontece no retorno da caçamba cheia e na correção da NF, não na pesagem da venda, e não bloqueia se a empresa a desligar.

**Fora do escopo:** DDoS volumétrico, máquina do usuário comprometida e acesso físico ao servidor.

**Riscos aceitos que ficam:**

- O dono da plataforma, com as CLIs e o servidor, pode ler e alterar tudo; a auditoria não o limita.
- Perda de até 24 h de dados no modo local, sem envio contínuo de WAL para outro local.
- Senha vazada passa quando o serviço de consulta está indisponível; a falha fica na auditoria.
- Espera de até 15 minutos para entrar em aparelho novo enquanto a conta está sob ataque.
- Backup em S3 preparado, mas não validado em nuvem.
- `'unsafe-inline'` em `style-src` na CSP: estilo injetado não é bloqueado.
- A página de erro global do Next.js é estática, não recebe nonce e pode ficar sem interação.

**Riscos aceitos com correção planejada:**

- Avisos de indisponibilidade, backup parado, disco cheio e pico de recusas prontos e testados no job `recuperacao` do CI (`infra/scripts/verificar-saude.sh`), mas **não agendados**: até o agendamento, antes de entrar dado real, nada avisa sozinho. Backup em S3 continua com conferência manual.

## CI e gestão de segredos

- Segredos ficam apenas em `.env` locais (ignorados pelo Git) ou secrets do ambiente de deploy.
- O CI executa `npm audit --omit=dev --audit-level=high`, `gitleaks` em todo o histórico, CodeQL (`javascript-typescript` e `actions`), cobertura mínima de 85% em branches e testes de integração executados com a role de runtime (`yard_flow_app`) e manutenção (`yard_flow_manutencao`).
- Toda segunda-feira, `auditoria.yml` roda `npm audit` com as dependências de desenvolvimento e o Trivy nas imagens de backend, frontend e PostgreSQL. Falha com vulnerabilidade alta ou crítica; nas imagens, só quando já existe correção. Nesse caso, reconstruir com `docker compose -f docker-compose.prod.yml build --pull --no-cache` ou atualizar o pacote; exceção só em `.trivyignore.yaml`, com motivo e validade. O GitHub desliga o agendamento após 60 dias sem atividade no repositório.
- As imagens de produção aplicam `apk upgrade` no build. As de backend e frontend não levam npm nem npx. A do PostgreSQL é própria (`infra/postgres/Dockerfile`): parte da oficial e troca o `gosu`, compilado com Go desatualizado, pelo `su-exec` do Alpine.

## Playbook de resposta a incidentes

Fluxo padrão em 6 passos cobrindo: **segredo vazado no Git**, **entrada maliciosa ou abuso de conta**, **suspeita de vazamento entre empresas** e **indisponibilidade ou corrupção do banco**:

1. **Detecção:** identificar via alertas do CI (`gitleaks`, CodeQL, `npm audit`), logs estruturados (`requestId`, picos de `401`/`403`/`429`), tabela `auditoria` ou falha de `/api/health`. **Antes de publicar correção ou recriar container, guardar o log:** ele é apagado junto com o container. O arquivo tem dado pessoal e fica fora do repositório.

   ```bash
   # na pasta do docker-compose.prod.yml
   ( umask 077; docker compose -f docker-compose.prod.yml logs --no-color --timestamps api web > ~/"incidente-$(date -u +%Y%m%dT%H%M%SZ).log" )

   # recusas 403 e 404 por usuário
   sed -nE 's/.*"evento":"http.recusado".*"status":(403|404).*"usuarioId":([0-9]+).*/status \1 usuario \2/p' ~/incidente-*.log | sort | uniq -c | sort -rn

   # origem das tentativas de login
   sed -nE 's/.*"evento":"(auth\.login_recusado|auth\.login_ip_bloqueado|auth\.conta_bloqueada)".*"ip":"([^"]+)".*/\1 \2/p' ~/incidente-*.log | sort | uniq -c | sort -rn
   ```
2. **Contenção imediata:**
   - *Segredo no Git:* revogar e rotacionar imediatamente a credencial/chave exposta (chave do cofre, senha de banco, webhook) antes de limpar histórico; para a chave do cofre, seguir "Troca da chave do cofre"; revalidar com `gitleaks detect`.
   - *Entrada maliciosa ou abuso de conta:* bloquear origem no proxy reverso, verificar se o payload foi barrado por `ValidationPipe`/guarda de consulta e revogar sessões suspeitas. Uma conta: na tela Usuários, desativar (a sessão cai na hora) e redefinir a senha. `ADMIN` comprometido: comando `redefinir-admin` abaixo.
   - *Suspeita de vazamento entre empresas:* suspender imediatamente a empresa afetada com o comando `suspender-empresa` abaixo (bloqueia login, revoga sessões abertas, pausa fila do espelho e grava auditoria) e preservar logs pelo `requestId`.
   - *Banco comprometido:* revogar privilégios da role afetada e isolar a instância.

   Comandos no servidor, com `DATABASE_URL_MIGRACAO` definida no ambiente. `CODIGO` e `EMAIL` em minúsculas; a frase de `--confirmacao` precisa ser exata:

   ```bash
   cli() { docker compose -f docker-compose.prod.yml run --rm -e DATABASE_URL_MIGRACAO api node "dist/db/cli/$1.js" "${@:2}"; }

   # ADMIN comprometido: derruba as sessões, zera o MFA e mostra a senha temporária uma única vez
   cli redefinir-admin --codigo CODIGO --email EMAIL --motivo "MOTIVO" --confirmacao REDEFINIR_ADMIN:CODIGO:EMAIL --resetar-mfa

   # empresa inteira
   cli suspender-empresa --codigo CODIGO --motivo "MOTIVO" --confirmacao SUSPENDER:CODIGO
   ```
3. **Erradicação:** corrigir a causa raiz (regra de negócio, política RLS, filtro de consulta ou dependência) e adicionar teste negativo de regressão sob `yard_flow_app`.
4. **Recuperação:** conferir que o log do passo 1 foi guardado e publicar nova build após todos os checks do CI verdes; se envolver restauração de banco, seguir o procedimento documentado de restauração isolada (PITR) conferindo contagens por tabela antes de religar o tráfego. Empresa suspensa volta com o comando abaixo (função `cli` do passo 2):

   ```bash
   cli reativar-empresa --codigo CODIGO --motivo "MOTIVO"
   ```
5. **Comunicação:** notificar o administrador da empresa afetada (troca de senha, reconfiguração de MFA ou reativação) e, havendo incidente de dado pessoal com risco relevante, cumprir o art. 48 da LGPD.
6. **Pós-incidente:** registrar causa raiz, janela de impacto, evidência de auditoria e teste automatizado que impeça recorrência.

## Troca da chave do cofre

Troca `COFRE_CHAVE_V1` por `COFRE_CHAVE_V2` sem ninguém recadastrar o MFA. Vale para troca preventiva. A função `cli` é a do passo 2 do playbook.

1. Fazer um backup e conferir que ele terminou.
2. Gerar a V2 com `openssl rand -hex 32` e guardar uma cópia fora do servidor, separada do backup.
3. Definir `COFRE_CHAVE_V2` no ambiente, **mantendo a V1**, e publicar: `docker compose -f docker-compose.prod.yml up -d api`. Daqui em diante o que é novo já sai cifrado com a V2.
4. Recifrar o que está gravado, de todas as empresas, inclusive suspensas:

   ```bash
   cli recifrar-cofre
   ```

   É uma transação só: se um registro falhar, nada muda, e a mensagem diz qual é. Pode ser repetido. Enquanto roda, logins com MFA esperam.
5. Conferir. Este comando não grava e usa só a V2:

   ```bash
   cli recifrar-cofre --conferir
   ```

   Só seguir se terminar sem erro.
6. Retirar `COFRE_CHAVE_V1` do ambiente e repetir o `up -d api` do passo 3.
7. Testar um login com MFA. Se falhar, recolocar a V1 e reiniciar.

Cuidados:

- Depois da primeira gravação em V2, voltar a uma versão do sistema anterior a esta troca quebra o MFA.
- Os backups feitos antes da troca (até 31 dias) só abrem com a V1: guardá-la offline até o último vencer.
- Navegador que não entrar entre os passos 3 e 6 perde só o comprovante de navegador conhecido, e o recebe de novo no próximo login.
- O comando, nos dois modos, exige a role de migração: com uma role sujeita à RLS ele veria zero linhas, por isso recusa.
- **Se a V1 vazou junto com uma cópia do banco, recifrar não basta:** quem tem as duas já leu os segredos. É preciso recadastrar os autenticadores e trocar as credenciais de integração.

## Reporte de vulnerabilidades

Para reportar falhas de segurança, abra um canal privado com o mantenedor antes de divulgar detalhes publicamente.

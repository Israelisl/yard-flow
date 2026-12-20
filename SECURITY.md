# Política e Arquitetura de Segurança — Yard Flow

Este documento descreve os controles de segurança aplicados no backend (`yard-flow-api`) e no frontend (`yard-flow-web`), bem como o procedimento padrão de resposta a incidentes.

## Controles na API (`backend/`)

- **Autenticação e autorização:** todas as rotas (exceto `POST /api/auth/login` e `GET /api/health`) exigem JWT (`HS256` com `iss` e `aud` validados) e autorização explícita por perfil (`ADMIN`, `BALANCA`, `CAMPO`).
- **Força bruta e rate limit:** limite global de requisições por IP (com suporte a `TRUST_PROXY`), rate limit dedicado em login, exportação `.xlsx` (`10/min`) e consulta em linguagem natural (`15/min`), além de bloqueio progressivo por conta no login.
- **Validação e integridade:** `ValidationPipe` com `whitelist: true` e `forbidNonWhitelisted: true`, limite de payload (`100kb`), neutralização de Unicode invisível/BiDi, consultas SQL parametrizadas pelo Drizzle, travas transacionais (`FOR UPDATE`) contra corrida e restrições `CHECK` no PostgreSQL.
- **Cabeçalhos e superfície reduzida:** `helmet`, CORS com lista explícita de origens (`CORS_ORIGINS`), Swagger (`/docs`) desabilitado em produção e logs sem e-mail em claro.
- **Exportação Excel (`.xlsx`):** gerador próprio em memória (`node:zlib`, zero dependências externas vulneráveis), neutralização de *Formula Injection* (`=`, `+`, `-`, `@`, `\t`, `\r`) e limite rígido de linhas por exportação.
- **Espelho Google Sheets:** validação anti-SSRF restrita a `https://script.google.com/macros/s/...`, token enviado apenas em cabeçalho HTTP (nunca em querystring), comparação em tempo constante (`timingSafeEqual`), `redirect: 'manual'`, timeout, retry com backoff e circuit breaker.
- **Consulta em linguagem natural (`POST /api/consulta-ia`):** estritamente somente leitura com catálogo fechado de consultas tipadas, guarda anti prompt-injection e sem acesso à tabela `usuarios`.
- **Banco de dados:** usuário de aplicação separado do usuário de migrações, sem privilégio de superusuário nem `DROP`; testes de integração recusam rodar contra qualquer banco cujo nome não termine em `_test`.

## Controles no Frontend (`frontend/`)

- **Sessão via BFF (`HttpOnly`):** o JWT nunca é armazenado em `localStorage`, `sessionStorage` ou cookies acessíveis por JavaScript; fica exclusivamente em cookie `HttpOnly`, `SameSite=Lax` (e `Secure` em produção).
- **Proxy com allowlist:** `/api/proxy/[...caminho]` aceita apenas prefixos explicitamente autorizados, bloqueia *path traversal* (`..`, `%`) e não permite encaminhamento arbitrário (anti-SSRF).
- **CSP e cabeçalhos:** `Content-Security-Policy` sem `unsafe-eval` em produção, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` e proteção anti Open Redirect no parâmetro `retorno` do login.
- **Prevenção de XSS:** nenhuma renderização via `dangerouslySetInnerHTML`; entradas e respostas textuais são renderizadas como texto puro pelo React.

## CI e gestão de segredos

- Segredos ficam apenas em arquivos `.env` locais (ignorados pelo Git) ou em secrets do ambiente de deploy.
- O workflow de CI executa `npm audit --omit=dev --audit-level=high` em `backend/` e `frontend/`, além de varredura de segredos com `gitleaks` em todo o histórico.

## Resposta a incidentes

Fluxo padrão em 6 passos para os cenários mais prováveis (**vazamento de `JWT_SECRET` ou credencial**, **abuso/força bruta em conta** e **indisponibilidade ou corrupção do banco**):

1. **Detecção:** identificar o evento nos logs da API (`401`/`403`/`429` em sequência, bloqueio por conta), no alerta do CI (`gitleaks`/`npm audit`) ou em falha de `/api/health`.
2. **Contenção:**
   - *Credencial ou `JWT_SECRET` vazado:* rotacionar imediatamente `JWT_SECRET` (invalida todas as sessões) ou desativar o usuário (`ativo = false`) e redefinir a senha.
   - *Abuso de conta ou IP:* bloquear a origem no proxy reverso e manter o bloqueio progressivo ativo.
   - *Banco comprometido:* revogar acesso da role afetada e isolar a instância.
3. **Erradicação:** remover o vetor (revogar chave antiga no provedor, atualizar dependência vulnerável, corrigir regra ou rota afetada).
4. **Recuperação:** subir nova build após CI verde ou restaurar o último backup íntegro testado, validando `/api/health` e fluxos críticos.
5. **Comunicação:** avisar operadores afetados (ex.: necessidade de novo login ou troca de senha) e, se houver vazamento de dado pessoal com risco relevante, seguir o art. 48 da LGPD (ANPD e titulares).
6. **Pós-incidente:** registrar causa raiz, impacto, correção aplicada e teste de regressão para evitar recorrência.

## Reporte de vulnerabilidades

Para reportar falhas de segurança, abra um canal privado com o mantenedor antes de divulgar detalhes publicamente.

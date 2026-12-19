# Yard Flow

Sistema para controlar o ciclo das caçambas de resíduos de um pátio industrial: envio de caçambas vazias às subcontratadas, retorno com carga, pesagem, conferência da nota fiscal e venda/coleta pelas compradoras de material.

O banco de dados PostgreSQL é a fonte única da verdade. Planilhas (Google Sheets e Excel) serão apenas espelho e exportação.

## Como funciona o ciclo

1. A caçamba **vazia** está no pátio e **sai** para uma subcontratada, já com o material que vai receber.
2. A subcontratada enche a caçamba. No **retorno**, ela é pesada e o peso líquido é conferido com o da nota fiscal da subcontratada, dentro de uma tolerância configurável. Se a divergência passar da tolerância, a caçamba fica bloqueada até a correção da nota fiscal.
3. A caçamba **cheia** aguarda a venda. Na **coleta**, a compradora retira a carga, que é pesada, e o número da nota fiscal da venda é registrado, ou fica pendente até ser informado.
4. A caçamba coletada sai de operação e **volta vazia** da compradora, reiniciando o ciclo.

Algumas caçambas ficam **fixas** em baias do pátio e são trocadas quando enchem. As regras completas estão em [docs/regras-de-negocio.md](docs/regras-de-negocio.md).

## Situação do projeto

| Parte | Situação |
|---|---|
| Banco de dados: schema, migrações, seed e importação de caçambas | Pronto |
| Autenticação (JWT) | Pronto |
| Consultas: caçambas, cadastros, painel e estoque por subcontratada | Pronto |
| Movimentações: saída vazia, retorno cheia, correção de NF, venda/coleta, preenchimento da NF da venda, retorno da compradora, troca de fixas, movimentação interna, estorno e histórico | Pronto |
| Frontend web (Next.js, PWA) | Pronto (login BFF HttpOnly, painel, caçambas, estoque por subcontratada, movimentações e histórico) |
| Programação diária de coletas | Planejado |
| Espelho no Google Sheets e exportação para Excel | Planejado |

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Linguagem e runtime | TypeScript, Node.js 22.12 ou superior |
| API | NestJS 12, documentação OpenAPI/Swagger |
| Banco de dados | PostgreSQL 16, Drizzle ORM, migrações SQL versionadas |
| Autenticação | JWT, senhas com bcrypt |
| Testes | Vitest, com testes de integração em banco PostgreSQL próprio |
| Ambiente de desenvolvimento | Docker Compose (banco de dados) |

## Como rodar em desenvolvimento

Requisitos: Node.js 22.12+, Docker com Compose e Git.

**1. Banco de dados**

```bash
docker compose up -d
```

O usuário, a senha e o nome do banco estão no `docker-compose.yml`. O banco fica acessível apenas na máquina local, na porta 5433.

**2. Configuração do backend**

```bash
cd backend
cp .env.example .env
```

Edite o `.env` e preencha:

- `DATABASE_URL`: `postgresql://USUARIO:SENHA@localhost:5433/yard_flow`, com os dados do `docker-compose.yml`.
- `JWT_SECRET`: um segredo aleatório de pelo menos 32 caracteres. Para gerar:

  ```bash
  node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
  ```

As demais variáveis são descritas em [backend/README.md](backend/README.md#variáveis-de-ambiente). Para rodar os testes de integração, defina também `DATABASE_URL_TEST` (veja [Testes](backend/README.md#testes)).

**3. Dependências, banco e primeiro usuário**

```bash
npm ci
npm run db:migrate
npm run db:seed
npm run db:criar-usuario -- --nome "Seu Nome" --email voce@exemplo.com
```

O `db:seed` carrega dados fictícios de demonstração. O `db:criar-usuario` imprime uma senha temporária **uma única vez**; anote-a.

**4. Subir a API**

```bash
npm run dev
```

- API: `http://localhost:3000/api` (verificação de saúde em `/api/health`)
- Documentação interativa: `http://localhost:3000/docs`

Para entrar, use `POST /api/auth/login` com o e-mail e a senha temporária, copie o `accessToken` e informe-o em **Authorize** no Swagger. Em seguida, troque a senha temporária em `POST /api/auth/trocar-senha`.

Para carregar as caçambas de verdade, veja [backend/seed-data/README.md](backend/seed-data/README.md).

## Estrutura do repositório

```text
yard-flow/
├── backend/              API (NestJS), schema e migrações do banco, scripts
│   └── seed-data/        Dados iniciais e formato dos arquivos de importação
├── docs/                 Regras de negócio e decisões técnicas
├── docker-compose.yml    PostgreSQL para desenvolvimento
└── README.md
```

## Documentação

- [Regras de negócio](docs/regras-de-negocio.md)
- [Decisões técnicas](docs/decisoes-tecnicas.md)
- [Backend: rotas, scripts, variáveis e testes](backend/README.md)
- [Dados iniciais e importação de caçambas](backend/seed-data/README.md)

## Segurança

- Todas as rotas, exceto login e `/api/health`, exigem token JWT (`HS256`, com `iss` e `aud` verificados) e autorização por perfil (`ADMIN`, `BALANCA`, `CAMPO`).
- Limite de requisições por IP (com suporte a `TRUST_PROXY`) e bloqueio progressivo por conta no login.
- Cabeçalhos de segurança via `helmet`, CORS com lista explícita de origens (`CORS_ORIGINS`), limite de corpo HTTP (`100kb`) e Swagger (`/docs`) desabilitado em produção.
- Entradas validadas (`whitelist` + recusa de campos desconhecidos), neutralização de Unicode invisível/BiDi, consultas SQL parametrizadas pelo Drizzle e logs sem e-mail em claro.
- Usuário da aplicação no PostgreSQL separado do usuário de migrações, sem privilégio de superusuário nem `DROP`.
- Segredos ficam somente no `.env` (não versionado); o CI roda `npm audit` e varredura de segredos (`gitleaks`).

## Resposta a incidentes

Fluxo padrão em 6 passos para os cenários mais prováveis (**vazamento de `JWT_SECRET` ou credencial**, **abuso/força bruta em conta** e **indisponibilidade ou corrupção do banco**):

1. **Detecção:** identificar o evento nos logs da API (`401/403/429` em sequência, bloqueio por conta), no alerta do CI (`gitleaks`/`npm audit`) ou em falha do `/api/health`.
2. **Contenção:**
   - *Credencial/JWT vazado:* rotacionar imediatamente `JWT_SECRET` (invalida todas as sessões) ou desativar o usuário (`ativo = false`) e trocar a senha.
   - *Abuso de conta/IP:* bloquear a origem no proxy reverso e manter o bloqueio progressivo ativo.
   - *Banco comprometido:* revogar acesso da role afetada e isolar a instância.
3. **Erradicação:** remover o vetor (revogar chave antiga no provedor, aplicar patch da dependência vulnerável, corrigir regra/rota afetada).
4. **Recuperação:** subir nova build após CI verde ou restaurar o último backup íntegro testado, validando `/api/health` e fluxos críticos.
5. **Comunicação:** avisar operadores afetados (ex.: necessidade de novo login ou troca de senha) e, se houver vazamento de dado pessoal com risco relevante, seguir o art. 48 da LGPD (ANPD e titulares).
6. **Pós-incidente:** registrar causa raiz, impacto, correção aplicada e teste de regressão para evitar recorrência.

## Licença

Software proprietário. Todos os direitos reservados.

## Autor

Israel Lemes— [@Israelisl](https://github.com/Israelisl)

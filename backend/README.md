# Backend

API REST do Yard Flow (`yard-flow-api`), feita com NestJS e PostgreSQL. Visão geral do sistema em [../README.md](../README.md).

Todas as rotas ficam sob o prefixo `/api`. A documentação interativa (Swagger) fica em `/docs`.

## Organização do código

```text
src/
├── main.ts               Inicialização da API e Swagger
├── app.setup.ts          Prefixo /api, validação global e encerramento (compartilhado com os testes)
├── app.module.ts         Módulo raiz: configuração, banco, limite de requisições, guarda de autenticação
├── config/               Validação das variáveis de ambiente
├── common/               Decorators e DTOs compartilhados
├── db/
│   ├── schema.ts         Tabelas, enums e restrições (Drizzle)
│   ├── seed.ts           Carga dos cadastros iniciais
│   ├── import-cacambas.ts  Importação de caçambas a partir de CSV
│   └── criar-usuario.ts  Criação e redefinição de usuários
├── modules/              Um módulo por assunto: auth, cacambas, movimentacoes, dashboard,
│                         programacoes, relatorios, sheets, consulta-ia, locais, materiais,
│                         compradoras, subcontratadas, transportadoras, health
└── test-utils/           Apoio aos testes: banco de testes, cenário de dados e API de teste
drizzle/                  Migrações SQL geradas e versionadas
seed-data/                Dados iniciais (ver seed-data/README.md)
```

## Rotas disponíveis

Exceto `login` e `health`, todas exigem o cabeçalho `Authorization: Bearer <accessToken>`.

| Método e rota | O que faz |
|---|---|
| `POST /api/auth/login` | Entra no sistema e devolve o token de acesso |
| `GET /api/auth/me` | Dados do usuário logado |
| `POST /api/auth/trocar-senha` | Troca a senha do usuário logado |
| `GET /api/health` | Verifica se a API e o banco estão respondendo |
| `GET /api/cacambas` | Lista as caçambas, com filtros opcionais |
| `GET /api/cacambas/:id` | Busca uma caçamba |
| `GET /api/dashboard/resumo` | Quantidades por situação, local, subcontratada e material |
| `GET /api/dashboard/subcontratadas` | Estoque em cada subcontratada: quantidade, números e material |
| `GET /api/movimentacoes` | Histórico de movimentações, da mais recente para a mais antiga, com filtros |
| `POST /api/movimentacoes/saida-vazia` | Registra a saída de uma caçamba vazia para uma subcontratada |
| `POST /api/movimentacoes/retorno-cheia` | Registra o retorno de uma caçamba cheia da subcontratada, com pesagem e conferência da NF |
| `POST /api/movimentacoes/correcao-nf` | Corrige a NF da subcontratada de uma caçamba bloqueada; libera a caçamba se a divergência voltar para dentro da tolerância |
| `POST /api/movimentacoes/venda-coleta` | Registra a venda e a coleta de uma caçamba pela compradora, com pesagem; a caçamba sai de operação e a NF da venda pode ficar pendente |
| `PATCH /api/movimentacoes/:id/nf-venda` | Preenche o número da NF da venda em uma `VENDA_COLETA` criada com NF pendente (`ADMIN`, `CONTROLE` e `LOGISTICA`) |
| `PATCH /api/movimentacoes/:id/nf-venda/correcao` | Corrige o número da NF da venda já informado, com justificativa, mesmo depois que a caçamba voltou (`ADMIN` e `CONTROLE`) |
| `POST /api/movimentacoes/retorno-compradora` | Registra a volta vazia de uma caçamba coletada (para área de vazias ou troca de fixa em baia) |
| `POST /api/movimentacoes/interna` | Transfere uma caçamba no pátio de um local para outro compatível com sua situação |
| `POST /api/movimentacoes/:id/estorno` | Desfaz a última movimentação válida de uma caçamba (ou par de troca de fixas) sem apagar o histórico (`ADMIN` e `CONTROLE`) |
| `GET /api/programacoes`, `POST /api/programacoes`, `PATCH /api/programacoes/:id/cancelar` | Lista, agenda e cancela coletas diárias (`ADMIN` e `CONTROLE` para escrita) |
| `GET /api/relatorios/cacambas.xlsx`, `/movimentacoes.xlsx`, `/estoque-subcontratadas.xlsx` | Exporta planilhas `.xlsx` em memória com proteção contra *Formula Injection* (`10/min`); a de movimentações exige `de` e `ate` |
| `GET /api/auditoria` | Trilha de auditoria paginada, com filtros (`ADMIN` e `AUDITOR`) |
| `POST /api/consulta-ia` | Consulta em linguagem natural (somente leitura, catálogo fechado de consultas, `15/min`) |
| `GET /api/locais`, `/materiais`, `/compradoras`, `/subcontratadas`, `/transportadoras` | Listam os cadastros (e `/:id` busca um) |

Filtros de `GET /api/cacambas`: `statusCarga`, `perfilUso`, `tipoRecipiente`, `proprietarioId`, `localId`, `subcontratadaId`, `materialId`, `semMaterial` e `busca` (parte do número). A listagem de caçambas e a de programações aceitam `limite` (padrão e máximo 1.000) e `deslocamento`. Os dois endpoints do painel aceitam `proprietarioId`. As listas de cadastros aceitam `ativo`, e `/materiais` também `compradoraId`.

Filtros de `GET /api/movimentacoes`: `cacambaId`, `subcontratadaId`, `tipoOperacao`, `limite` (padrão 50, máximo 200) e `deslocamento`.

Filtros de `GET /api/auditoria`: `acao`, `alvoTipo`, `alvoId`, `de`, `ate`, `limite` e `deslocamento`.

Os `POST` de movimentação e de `/api/suporte/chamados` aceitam o cabeçalho `Idempotency-Key`, para repetir um envio sem gravar em dobro.

Os códigos de erro de regra de negócio estão documentados em [../docs/regras-de-negocio.md](../docs/regras-de-negocio.md). Controles de segurança e resposta a incidentes ficam em [../SECURITY.md](../SECURITY.md).

## Variáveis de ambiente

Copie `.env.example` para `.env`. A API recusa iniciar se uma variável obrigatória estiver ausente ou inválida.

| Variável | Obrigatória | Padrão | Descrição |
|---|---|---|---|
| `DATABASE_URL` | Sim | | Conexão com o PostgreSQL (`postgresql://usuario:senha@host:porta/banco`) |
| `DATABASE_URL_TEST` | Só para os testes | | Banco usado pelos testes de integração: mesmo servidor, com nome terminado em `_test`. Os testes apagam os dados dele; nunca aponte para o banco real |
| `TOLERANCIA_PESO_PERCENT` | Não | `4` | Divergência máxima aceita entre o peso da nota fiscal e o peso aferido, de 0 a 100. No retorno cheia, acima dela a justificativa é obrigatória e a caçamba fica bloqueada; na correção de NF, dentro dela a caçamba é liberada |
| `PORT` | Não | `3000` | Porta da API |
| `GOOGLE_APPS_SCRIPT_URL` | Não | | URL `https://script.google.com/macros/s/...` do espelho assíncrono no Google Sheets |
| `GOOGLE_WEBHOOK_TOKEN` | Não | | Token enviado no cabeçalho `X-Webhook-Token` para autenticar o espelho no Apps Script |
| `GOOGLE_ESPELHO_EMPRESA_ID` | Com o espelho | | Id da única empresa cujas movimentações vão para a planilha |
| `COFRE_CHAVE_V1` | Em produção, ao menos uma das duas | | 32 bytes em hexadecimal; cifra o segredo do MFA e as credenciais de integração, e assina o comprovante de navegador conhecido no login |
| `COFRE_CHAVE_V2` | Na troca da chave | | Mesmo formato, diferente da V1. Quando existe, cifra e assina tudo o que é novo; a V1 fica só para ler o antigo. Passo a passo no `SECURITY.md` |

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | API em modo desenvolvimento, reiniciando a cada alteração |
| `npm run build` | Compila para `dist/` |
| `npm start` | Executa a API compilada |
| `npm test` | Executa todos os testes, inclusive os de integração (precisam do banco de testes; veja Testes) |
| `npm run test:unit` | Executa só os testes que não precisam de banco |
| `npm run test:watch` | Executa os testes a cada alteração |
| `npm run db:generate` | Gera uma migração a partir das mudanças em `schema.ts` |
| `npm run db:migrate` | Aplica as migrações pendentes |
| `npm run db:seed -- <arquivo>` | Carrega cadastros iniciais (padrão: `seed-data/exemplo.json`) |
| `npm run db:import-cacambas -- <csv> [--aplicar]` | Importa caçambas; sem `--aplicar` apenas simula |
| `npm run db:criar-usuario -- --nome "..." --email "..."` | Cria um usuário com senha temporária de 72 h (ADMIN configura MFA no primeiro acesso); `--redefinir` gera nova senha e encerra as sessões |
| `npm run db:push` | Sincroniza o schema sem gerar migração. **Use apenas em banco descartável** |

## Banco de dados

O schema fica em `src/db/schema.ts` e as migrações em `drizzle/`.

Para alterar o banco:

1. Edite `src/db/schema.ts`.
2. Rode `npm run db:generate` e **leia o SQL gerado**.
3. Rode `npm run db:migrate`.

Migrações já aplicadas não são editadas; qualquer correção entra em uma nova migração. Ao mudar valores de um enum com dados existentes, o SQL gerado pelo Drizzle pode falhar; nesse caso a migração precisa de ajuste manual para converter os dados antes de recriar o tipo (veja a migração `0003`).

Os pesos são armazenados em `numeric(10,2)` e as regras de integridade mais importantes (pesagem consistente, bloqueio, local ou subcontratada) estão no próprio banco como restrições `CHECK`.

## Testes

Os testes usam [Vitest](https://vitest.dev) e ficam ao lado do código, em arquivos `*.spec.ts`. Eles e a pasta `src/test-utils` não entram no build (`tsconfig.build.json`).

O Jest não foi adotado porque não carrega os pacotes do NestJS 12 (ESM) nessa configuração. O Vitest executa inclusive testes que montam módulos do Nest com injeção de dependência.

Há dois tipos de teste:

- `*.spec.ts`: unitários, sem banco (regras de negócio, validação dos dados de entrada, erros);
- `*.int.spec.ts`: de integração, contra um banco PostgreSQL próprio de testes, inclusive chamando a API de ponta a ponta, com login.

Para os de integração, defina `DATABASE_URL_TEST` no `.env`: o mesmo servidor do `DATABASE_URL`, com o nome do banco terminado em `_test` (por exemplo, `yard_flow_test`). O banco é criado e migrado automaticamente na primeira execução. **Esses testes apagam todos os dados desse banco.** Por segurança, o código recusa um nome que não termine em `_test` ou que seja igual ao do banco real.

```bash
npm test              # todos os testes (precisa do Docker ligado)
npm run test:unit     # só os que não precisam de banco
```

## Convenções

- Mensagens de commit em português, no formato `tipo: descrição` (`feat`, `fix`, `refactor`, `chore`, `docs`, `test`).
- Nomes de tabelas, colunas e rotas em português, como no domínio do negócio.

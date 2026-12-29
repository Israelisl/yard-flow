# Frontend (`yard-flow-web`)

Interface web PWA do Yard Flow construída com **Next.js 16 (App Router)**, **React 19**, **TypeScript** e **Vitest**. Visão geral do projeto em [../README.md](../README.md).

## Estrutura

```text
src/
├── app/
│   ├── page.tsx                  Landing industrial + resumo rápido + fluxo em 4 etapas
│   ├── login/                    Autenticação com proteção anti Open Redirect
│   ├── api/
│   │   ├── sessao/               BFF de login, logout e sessão (cookie HttpOnly)
│   │   └── proxy/[...caminho]/   Proxy autenticado com allowlist de rotas da API
│   └── (app)/                    Área autenticada (AppShell)
│       ├── dashboard/            Indicadores e estoque em unidades externas
│       ├── cacambas/             Consulta, filtros e exportação .xlsx
│       ├── movimentacoes/        Lançamentos, preenchimento de NF e estorno
│       ├── programacoes/         Programação diária de coletas
│       └── consulta/             Consulta em linguagem natural (somente leitura)
├── components/                   AppShell, Estados, FluxoEditorial, ThemeToggle
├── lib/                          Chamadas à API (navegador e servidor), allowlist do proxy, formatos, vocabulário e tipos
└── styles/                       CSS por área; a ordem dos imports em app/layout.tsx é a da cascata
```

## Variáveis de ambiente

Copie `.env.example` para `.env.local`:

| Variável | Obrigatória | Padrão | Descrição |
|---|---|---|---|
| `API_URL` | Em produção | `http://localhost:3000/api` (só fora de produção) | URL interna da `yard-flow-api`, com `/api`, consumida pelo BFF no servidor |

## Vocabulário configurável

Os rótulos voltados ao usuário para destinos externos (padrão: `Unidade externa` / `Unidades externas`) ficam centralizados em `src/lib/vocabulario.ts`, permitindo adaptar o termo sem alterar rotas de API nem o schema do banco.

## Design system e tema

- **Temas claro e escuro** alternáveis pelo componente `ThemeToggle` (sem depender de preferência fixa do sistema).
- **Tipografia:** `Big Shoulders` (títulos condensados), `IBM Plex Sans` (interface) e `JetBrains Mono` (números, códigos de caçamba, pesos e NFs).
- **Contraste e acessibilidade:** tokens verificados para WCAG 2.2 AA e respeito a `prefers-reduced-motion`. Detalhes em [../docs/ux-guia.md](../docs/ux-guia.md).

## Segurança

- Sessão armazenada exclusivamente em cookie `HttpOnly` no BFF (`/api/sessao/*`).
- Proxy `/api/proxy/*` restrito à allowlist em `src/lib/proxy-allowlist.ts`.
- CSP das páginas com nonce por pedido em `src/proxy.ts`; CSP fixa de `/api` e dos arquivos estáticos, `X-Frame-Options: DENY` e `nosniff` em `next.config.ts`. Pasta nova em `public/` entra nas duas listas.
- Detalhes completos em [../SECURITY.md](../SECURITY.md).

## Scripts

```bash
npm ci                # instala dependências
npm run dev           # sobe em http://localhost:3001
npm run lint          # ESLint (flat config do Next.js 16)
npm run typecheck     # checagem TypeScript (tsc --noEmit)
npm test              # testes unitários (Vitest)
npm run test:cov      # testes com cobertura mínima, como no CI
npm run build         # build de produção
```

### Testes de navegador (`npm run test:e2e`)

Treze fluxos com Playwright contra a API e o build de produção. Antes de rodar: `npm run build` no `backend/` e no `frontend/`, `npx playwright install --only-shell chromium` e `DATABASE_URL_TEST` definida no ambiente (o `backend/.env` não é lido pelo Playwright). Os testes usam o mesmo servidor, mas criam e **apagam** um banco próprio, `yard_flow_e2e_test`; a API sobe na porta 3100 e o site na 3101.

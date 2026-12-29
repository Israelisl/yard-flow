# Yard Flow

Sistema operacional para controle de caçambas **roll-on/roll-off** e **poliguindaste**: gestão de pátio, saídas para unidades externas (clientes, obras ou subcontratadas), pesagem rodoviária, conferência de nota fiscal com bloqueio automático por divergência, programação de coletas, exportação `.xlsx` e consulta em linguagem natural.

O PostgreSQL é a fonte única da verdade. Para integração com planilhas:
- **Google Sheets, uma única empresa (opcional):** cada movimentação é enviada direto para a planilha da empresa configurada nas variáveis `GOOGLE_*`. Sem elas, nada é enviado.
- **Google Sheets por empresa (não está pronta):** a fila existe só no banco. Nenhum fluxo do sistema a preenche nem a consome.
- **Excel:** exportação em `.xlsx` sob demanda. Não há sincronização contínua.

## Ciclo operacional

1. **Caçamba vazia no pátio:** baia demarcada, tipo de recipiente e tara padrão cadastrados.
2. **Saída e pesagem:** expedição para unidade externa com material definido e validação de compatibilidade.
3. **Retorno e conferência de NF:** pesagem rodoviária comparada ao peso da NF; divergência acima da tolerância bloqueia a venda automaticamente até correção auditada.
4. **Venda, coleta e retorno:** agendamento diário de coleta, registro de venda/NF e retorno vazio para o pátio ou troca de caçamba fixa.

## Arquitetura

Serviços do `docker-compose.prod.yml`:

```mermaid
flowchart LR
  navegador["Navegador ou PWA"]
  borda["HTTPS na borda<br/>Tailscale ou proxy reverso"]
  subgraph servidor["Servidor (Docker Compose)"]
    web["web: Next.js<br/>páginas e BFF"]
    api["api: NestJS<br/>regras e permissões"]
    banco[("PostgreSQL 16<br/>RLS por empresa")]
  end
  copia["Backup e WAL cifrados<br/>em outro disco"]
  sheets["Google Sheets<br/>(opcional)"]

  navegador -->|cookie HttpOnly| borda --> web
  web -->|token de sessão| api
  api -->|role sem BYPASSRLS| banco
  banco -.-> copia
  api -.->|cada movimentação| sheets
```

O navegador só fala com o `web`. O token fica num cookie que o JavaScript da página não lê, e o BFF só repassa rotas da allowlist. O `web` não alcança o banco: só a `api` está nas duas redes do Docker. Os controles estão em [SECURITY.md](SECURITY.md).

## Pastas do repositório

```text
yard-flow/
├── backend/              API REST (NestJS 12, Drizzle ORM, PostgreSQL 16, Vitest)
├── frontend/             Interface web PWA (Next.js 16, BFF HttpOnly, CSP, Vitest)
├── infra/                Scripts de backup, PITR e runbook de operação em produção
├── docs/                 Regras de negócio, decisões técnicas e guia de UX
├── docker-compose.yml    PostgreSQL 16 local (porta 5433)
├── SECURITY.md           Arquitetura de segurança e plano de resposta a incidentes
├── CREDITS.md            Créditos de fotografias, capturas, SVGs e fontes
├── LICENSE               Termos de direitos autorais do código-fonte
└── README.md
```

## Início rápido

Requisitos: **Node.js 26.15.1+**, **Docker Compose** e **Git**.

```bash
# 1. Subir PostgreSQL local (127.0.0.1:5433)
docker compose up -d

# 2. Backend (API em http://localhost:3000/api)
cd backend && cp .env.example .env && npm ci
npm run db:migrate && npm run db:seed
npm run db:criar-usuario -- --nome "Admin Local" --email admin@exemplo.com
npm run dev

# 3. Frontend (Web em http://localhost:3001)
cd ../frontend && cp .env.example .env.local && npm ci
npm run dev
```

## Resposta a incidentes

O procedimento operacional de detecção, contenção, erradicação, recuperação (incluindo PITR), comunicação e pós-incidente está documentado em [SECURITY.md](SECURITY.md#playbook-de-resposta-a-incidentes) e [infra/OPERACAO-PRODUCAO.md](infra/OPERACAO-PRODUCAO.md).

## Documentação e referências

- [Backend: rotas, variáveis, migrações e testes](backend/README.md)
- [Frontend: BFF, design system, vocabulário e scripts](frontend/README.md)
- [Segurança e resposta a incidentes](SECURITY.md)
- [Política de Privacidade (rota pública `/privacidade`)](frontend/src/app/privacidade/page.tsx)
- [Termos de Uso (rota pública `/termos`)](frontend/src/app/termos/page.tsx)
- [Créditos de ativos e fontes](CREDITS.md)
- [Regras de negócio](docs/regras-de-negocio.md)
- [Decisões técnicas](docs/decisoes-tecnicas.md)
- [Guia de UX/UI](docs/ux-guia.md)

## Licença e autor

Software proprietário. Todos os direitos reservados (ver [LICENSE](LICENSE)).
Israel Lemes ([@Israelisl](https://github.com/Israelisl))

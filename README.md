# Yard Flow

Sistema operacional para controle de caçambas **roll-on/roll-off** e **poliguindaste**: gestão de pátio, saídas para unidades externas (clientes, obras ou subcontratadas), pesagem rodoviária, conferência de nota fiscal com bloqueio automático por divergência, programação de coletas, exportação `.xlsx` e consulta em linguagem natural.

O PostgreSQL é a fonte única da verdade; planilhas (Google Sheets e Excel) atuam apenas como espelho ou exportação.

## Ciclo operacional

1. **Caçamba vazia no pátio** — baia demarcada, tipo de recipiente e tara padrão cadastrados.
2. **Saída e pesagem** — expedição para unidade externa com material definido e validação de compatibilidade.
3. **Retorno e conferência de NF** — pesagem rodoviária comparada ao peso da NF; divergência acima da tolerância bloqueia a venda automaticamente até correção auditada.
4. **Venda, coleta e retorno** — agendamento diário de coleta, registro de venda/NF e retorno vazio para o pátio ou troca de caçamba fixa.

## Arquitetura do repositório

```text
yard-flow/
├── backend/              API REST (NestJS 12, Drizzle ORM, PostgreSQL 16, Vitest)
├── frontend/             Interface web PWA (Next.js 16, BFF HttpOnly, CSP, Vitest)
├── docs/                 Regras de negócio, decisões técnicas e guia de UX
├── docker-compose.yml    PostgreSQL 16 local (porta 5433)
├── SECURITY.md           Arquitetura de segurança e plano de resposta a incidentes
└── README.md
```

## Início rápido

Requisitos: **Node.js 22.12+**, **Docker Compose** e **Git**.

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

## Documentação

- [Backend — rotas, variáveis, migrações e testes](backend/README.md)
- [Frontend — BFF, design system, vocabulário e scripts](frontend/README.md)
- [Segurança e resposta a incidentes](SECURITY.md)
- [Regras de negócio](docs/regras-de-negocio.md)
- [Decisões técnicas](docs/decisoes-tecnicas.md)
- [Guia de UX/UI](docs/ux-guia.md)

## Licença e autor

Software proprietário. Todos os direitos reservados.
Israel Lemes — [@Israelisl](https://github.com/Israelisl)

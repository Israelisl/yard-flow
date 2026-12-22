# Guia de UX/UI e Design System — Yard Flow (`yard-flow-web`)

Documento analítico de UX, identidade visual, tokens e arquitetura de segurança do frontend do **Yard Flow**, derivado das regras reais do backend (`branch main`, `yard-flow-api`).

> **Nota de honestidade:** personas, dores e jornadas abaixo estão marcadas como **hipótese v1** (derivadas do domínio real descrito em `docs/regras-de-negocio.md`, ainda sem entrevistas formais registradas com `N`). Devem ser atualizadas após validação em campo.

---

## 1. Visão do produto e problema

**Promessa:** *Da saída da caçamba vazia ao retorno pesado, conferido contra a NF e coletado pela compradora — com o banco de dados como fonte única da verdade.*

- **Problema atual:** controle de caçambas em planilhas paralelas e mensagens de WhatsApp gera perda de rastreabilidade (caçambas "sumidas" em subcontratadas), divergência entre peso aferido e peso da NF sem trilha de auditoria, erros de material/proprietário e atrasos na cobrança/coleta.
- **Princípio de arquitetura:** zero lógica de negócio duplicada no frontend. Toda validação de estado, tolerância de peso, trava `for('update')` e autorização por perfil continua sendo imposta pela `yard-flow-api`.

---

## 2. Personas e contexto de uso *(hipótese v1)*

| Persona | Papel (`perfil`) | Dispositivo e ambiente | Dor principal | O que a faz confiar no sistema |
|---|---|---|---|---|
| **Operador de Pátio** | `LOGISTICA` | Celular/tablet no pátio aberto (sol forte, luvas, conexão instável) | Registrar saída vazia, retorno de compradora ou movimentação interna rápido sem errar o número da caçamba | Botões grandes (>= 44 px), alto contraste sob sol, lista filtrada só com caçambas válidas |
| **Operador de Balança** | `CONTROLE` | Desktop próximo à balança rodoviária (sessões longas, alta densidade) | Pesagem de retorno/venda, divergência de NF que bloqueia caçamba e preenchimento posterior de NF pendente | Números tabulares monoespaçados, avisos claros sem perder o formulário, atalho rápido para bloqueadas/NF pendente |
| **Gestor / Coordenador** | `ADMIN` | Desktop no escritório e celular em deslocamento | Visão imediata de estoque em subcontratadas, caçambas bloqueadas e desfazer lançamentos errados com auditoria | Painel objetivo sem ruído, trilha imutável de movimentações e confirmação clara em "Desfazer lançamento" |

### Regra do pico-fim nos fluxos críticos
- **Pior momento (pico):** tentar lançar uma operação sob pressa com o caminhão esperando na balança e receber um erro críptico ou perder os campos preenchidos.
- **Resposta da interface:** manter os campos preenchidos em caso de erro (`400`/`409`/`422`), traduzir o `codigo` da API em mensagem direta com ação sugerida e encerrar todo sucesso com confirmação inequívoca (número da caçamba, novo status, avisos destacados).

---

## 3. Mapa de capabilities (verificado no código em `main`)

Legenda: ✅ real (verificado na `yard-flow-api`) | ⚙️ configurável no setup | ❌ não faz ainda

- ✅ Login por sessão revogável com bloqueio progressivo, MFA para `ADMIN`, troca de senha e controle por perfil (`ADMIN`, `CONTROLE`, `LOGISTICA`, `AUDITOR`)
- ✅ Consulta de caçambas com filtros, painel resumo e estoque por subcontratada
- ✅ Saída vazia, retorno cheia (com cálculo de divergência e bloqueio), correção de NF, venda/coleta, preenchimento de NF da venda, retorno da compradora, troca de fixas (com lista fechada de substituíveis), movimentação interna e estorno ("Desfazer lançamento")
- ⚙️ Tolerância percentual de divergência de peso (`TOLERANCIA_PESO_PERCENT`) e cadastros iniciais (locais, materiais, subcontratadas, transportadoras, compradoras)
- ✅ Programação diária de coletas, exportação Excel, consulta em linguagem natural e trilha de auditoria (API)
- ❌ Espelho Google Sheets em produção: a fila existe, mas nada a consome ainda

---

## 4. Direção visual e estilo (`estilos-visuais-front` + `design-system-por-projeto`)

### Ficha de caráter e eixos (1 a 5)
- **Tom:** 2/5 (técnico, direto, sem formalismo jurídico nem informalidade excessiva)
- **Energia:** 2/5 (calmo e estável — erros de pesagem e movimentação custam caro)
- **Expressão:** 2/5 (sóbrio; cor só entra para ação primária e estados operacionais)
- **Densidade:** 4/5 no desktop (balança/gestão) e 2/5 no mobile (campo sob sol)
- **Risco percebido:** 5/5 (confiança, contraste alto e clareza acima de decoração)

### Estilo escolhido
- **Esqueleto:** **Design Suíço + Minimalismo** — grade rígida, alinhamento à esquerda, hierarquia por tamanho e peso, sem sombras decorativas nem glassmorfismo.
- **Tempero:** **Brutalismo funcional nos dados** — bordas finas de `1px`, superfícies chapadas e fonte monoespaçada com `tabular-nums` para códigos de caçamba (`R001`), pesos (`12.430,00 kg`), divergências (`4,00%`) e números de NF.
- **Anti-aparência genérica:** zero degradê roxo/azul, zero glow neon, zero emoji como ícone de interface, fundo off-white mineral (`#F5F4F0`) em vez de branco puro estéril.

### Direções avaliadas
1. **Escolhida — Grafite Quente + Laranja Industrial (Aço & Sinalização):** convenção real de pátio/logística industrial, alto contraste sob luz solar direta, neutros minerais levemente aquecidos.
2. **Descartada — Azul Petróleo + Cinza Frio:** mais próxima de ERP contábil de escritório; menor destaque operacional em campo sob sol.

---

## 5. Paleta, tokens e contraste verificado (WCAG 2.2 AA)

Todas as razões abaixo foram calculadas por script (exigência mínima WCAG 2.2 AA: `4,5:1` para texto normal, `3,0:1` para componentes):

| Par (frente / fundo) | Frente | Fundo | Razão | Status |
|---|---|---|---|---|
| Claro: texto / fundo | `#18191B` | `#F5F4F0` | `15.98:1` | AA OK |
| Claro: texto / superfície | `#18191B` | `#FFFFFF` | `17.59:1` | AA OK |
| Claro: texto suave / fundo | `#52555A` | `#F5F4F0` | `6.80:1` | AA OK |
| Claro: destaque / fundo | `#B83B0A` | `#F5F4F0` | `5.20:1` | AA OK |
| Claro: texto botão / destaque | `#FFFFFF` | `#B83B0A` | `5.73:1` | AA OK |
| Claro: sucesso / superfície | `#156E34` | `#FFFFFF` | `6.34:1` | AA OK |
| Claro: aviso / superfície | `#9A4406` | `#FFFFFF` | `6.56:1` | AA OK |
| Claro: erro / superfície | `#B41E1E` | `#FFFFFF` | `6.68:1` | AA OK |
| Claro: info / superfície | `#1D4ED8` | `#FFFFFF` | `6.70:1` | AA OK |
| Escuro: texto / fundo | `#ECECE8` | `#121417` | `15.58:1` | AA OK |
| Escuro: texto / superfície | `#ECECE8` | `#1B1E23` | `14.11:1` | AA OK |
| Escuro: texto suave / fundo | `#A3A7AE` | `#121417` | `7.64:1` | AA OK |
| Escuro: destaque / fundo | `#FB923C` | `#121417` | `8.15:1` | AA OK |
| Escuro: texto botão / destaque | `#121417` | `#FB923C` | `8.15:1` | AA OK |
| Escuro: sucesso / superfície | `#4ADE80` | `#1B1E23` | `9.59:1` | AA OK |
| Escuro: aviso / superfície | `#FBBF24` | `#1B1E23` | `10.01:1` | AA OK |
| Escuro: erro / superfície | `#F87171` | `#1B1E23` | `6.04:1` | AA OK |
| Escuro: info / superfície | `#60A5FA` | `#1B1E23` | `6.57:1` | AA OK |

- **Tipografia:** `Big Shoulders` (títulos condensados em caixa alta), `IBM Plex Sans` (corpo, labels e navegação — sans-serif técnica sem serifa) e `JetBrains Mono` (`font-variant-numeric: tabular-nums` para KPIs, códigos de caçamba, pesos e NFs), servidas via `next/font` no próprio build (sem CDN externa).
- **Alternância de tema:** seletor Sol / Lua lado a lado no cabeçalho, na home e no `/login`, respeitando `prefers-color-scheme` na primeira visita com troca manual em `[data-theme="light"|"dark"]`.
- **Estética industrial limpa:** grid técnico sutil (`24px × 24px`), bordas finas `1px` e cantos pouco arredondados (`2px` / `4px`).
- **Espaçamento e cantos:** escala de `4px`, cantos técnicos (`4px` em botões/inputs, `6px` em cartões), alvos de toque `>= 44px`, respeito a `prefers-reduced-motion`.

---

## 6. Segurança como parte da UX e registro de decisões

- **Decisão 0001 (Sessão via BFF + cookie `HttpOnly`):** o login passa por Route Handlers do Next.js (`/api/sessao/*`), gravando o token de sessão em cookie `HttpOnly`, `SameSite=Lax`, `Path=/` e `Secure` (em produção). O token nunca vai para `localStorage` nem fica acessível a scripts no navegador.
- **Decisão 0002 (Zero segredos em `NEXT_PUBLIC_*`):** a URL interna da API (`API_URL`) existe apenas no servidor Next.js; o cliente só chama `'self'`.
- **Decisão 0003 (CSP sem `unsafe-eval` em produção):** `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, `form-action 'self'`, além de `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` e `Referrer-Policy: strict-origin-when-cross-origin`.
- **Decisão 0004 (Microcopy operacional):** na interface, a operação `estorno` da API será apresentada como **"Desfazer lançamento"** (`ADMIN` e `CONTROLE`), com confirmação explícita e justificativa obrigatória.

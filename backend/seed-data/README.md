# Dados iniciais

Esta pasta guarda os arquivos usados para carregar o banco: os **cadastros** (JSON, pelo `db:seed`) e as **caçambas** (CSV, pelo `db:import-cacambas`).

| Arquivo | No Git? | Conteúdo |
|---|---|---|
| `exemplo.json` | Sim | Empresa demo fictícia: cadastros, 67 caçambas, histórico, coletas e vendas |
| `real.json` | **Não** (ignorado) | Cadastros reais |
| `*.csv` | **Não** (ignorados) | Caçambas reais a importar |

Dados reais nunca são versionados. Para trabalhar com eles, crie `real.json` e o CSV nesta pasta; o `.gitignore` já os protege.

## Cadastros (JSON)

```bash
npm run db:seed -- seed-data/real.json
```

Estrutura do arquivo (veja `exemplo.json`):

| Chave | Descrição |
|---|---|
| `transportadoras` | Lista de nomes. São as proprietárias das caçambas |
| `compradoras` | Lista de `{ nome, transportadora, materiais[] }`. A transportadora deve estar em `transportadoras` |
| `locais` | Lista de `{ nome, funcao }` do pátio |
| `subcontratadas` | Lista de nomes |
| `regrasColeta` | Opcional. Lista de `{ de, para }`: o material `de` é vendido como `para` (ex.: um material que sai como sua versão contaminada). Os dois devem ser da mesma compradora |
| `materiaisSomenteRollOn` | Opcional. Lista de materiais que caçambas poli não podem receber |
| `cacambas` | Opcional. Caçambas com a situação final de cada uma e, só na empresa demo, o `historico` que leva até ela |

Funções de local (`funcao`): `VAZIAS_GIRO`, `FIXAS`, `CHEIAS_VENDA`, `MISTO` e `FORA_OPERACAO`. Significado de cada uma em [../../docs/regras-de-negocio.md](../../docs/regras-de-negocio.md).

O seed é **aditivo e pode ser repetido**: cria o que não existe, nunca apaga nada e não altera o nome nem a compradora do que já existe. Apenas `regrasColeta` e `materiaisSomenteRollOn` são reaplicadas a cada execução. Para incluir uma nova compradora, material, subcontratada ou local, acrescente ao JSON e rode o seed de novo.

O seed roda em uma única transação: se algo falhar, nada é gravado.

### Histórico de demonstração

Cada passo de `historico` tem `op` e `dias` (há quantos dias aconteceu, contados de quando o seed roda). Os passos são executados pelos mesmos serviços da API, em ordem de data, então valem as mesmas regras de negócio. No fim, a situação de cada caçamba precisa bater com a do arquivo.

- Só a empresa `demo` aceita arquivo com histórico; com outra em `--empresa`, o seed recusa antes de gravar.
- Só caçamba criada naquela execução recebe histórico e coletas. As que já existiam ficam como estão, e rodar de novo não duplica nada.
- Os lançamentos são assinados pelo "Operador Demo", usuário inativo que não consegue entrar no sistema.
- As divergências do exemplo supõem a comparação de peso ativa e a tolerância padrão (4%).

Cuidados:

- Os nomes são **únicos em todo o banco**. Dois materiais com o mesmo nome, mesmo de compradoras diferentes, não são permitidos; o seed ignora o segundo sem avisar. Diferencie os nomes.
- Renomear um item ou mudá-lo de compradora não é feito pelo seed.

## Caçambas (CSV)

```bash
npm run db:import-cacambas -- seed-data/arquivo.csv            # simulação: não grava nada
npm run db:import-cacambas -- seed-data/arquivo.csv --aplicar  # grava
```

Sempre rode a simulação primeiro. Ela valida todas as linhas e mostra os problemas com o número da linha. Se **qualquer** linha tiver problema, nada é gravado. Ao aplicar, a gravação é uma única transação.

Números de caçamba que já existem no banco são **mantidos como estão** (não são atualizados). Por isso o CSV serve para incluir caçambas novas; depois da importação, o banco é a referência.

Colunas (primeira linha do arquivo, nesta grafia):

| Coluna | Descrição |
|---|---|
| `ID_Cacamba` | Número da caçamba, único |
| `Tara_Padrao_Kg` | Tara cadastrada em kg, maior que zero (vírgula ou ponto) |
| `Proprietario` | Nome de uma transportadora cadastrada |
| `Tipo_Recipiente` | `Poli Ecológica`, `Poli Convencional`, `Roll-on Ecológica` ou `Roll-on Reta` |
| `Perfil_Uso` | `Giro Subcontratada` ou `Fixa` (somente-fixa: uso exclusivo em baia, nunca vai a subcontratada) |
| `Localizacao_Atual` | Nome de um local ou de uma subcontratada cadastrados |
| `Material_Atual` | Material cadastrado; vazio se não tiver |
| `Status_Carga` | `Vazia`, `Em Enchimento`, `Cheia p/ Venda` ou `Coletada` |
| `Data_Atualizacao` | `dd/mm/aaaa` |
| `Versao_Backend` | Não é usada na importação; pode ficar vazia |
| `Material_Padrao` | Material sugerido para a caçamba; opcional |

Maiúsculas, acentos e espaços extras são ignorados na comparação dos nomes.

A importação também confere a coerência entre status e local:

- `Coletada` só em local de fora de operação, e só ela fica lá;
- em subcontratada, só `Em Enchimento`;
- caçamba somente-fixa não fica em subcontratada;
- `Vazia` só em local de vazias de giro;
- `Cheia p/ Venda` só em local de cheias ou misto.

Exemplo (dados fictícios, compatíveis com `exemplo.json`):

```csv
ID_Cacamba,Tara_Padrao_Kg,Proprietario,Tipo_Recipiente,Perfil_Uso,Localizacao_Atual,Material_Atual,Status_Carga,Data_Atualizacao,Versao_Backend,Material_Padrao
R001,2400,Transportadora A,Roll-on Ecológica,Giro Subcontratada,Subcontratada 1,Material 1,Em Enchimento,15/10/2026,,Material 1
R002,2350,Transportadora A,Roll-on Reta,Giro Subcontratada,Pátio Vazias,,Vazia,15/10/2026,,
P001,950,Transportadora B,Poli Ecológica,Giro Subcontratada,Pátio Cheias,Material 3,Cheia p/ Venda,16/10/2026,,Material 3
```

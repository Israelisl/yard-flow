# Regras de negócio

Este documento reúne as regras que o sistema aplica. Cada grupo indica sua situação:

- **Em vigor**: já garantida pelo banco de dados, pelos scripts de importação ou pela API.
- **Definida**: aprovada, com o banco já preparado; passa a valer com a operação de movimentação correspondente, que está em desenvolvimento.

## 1. Cadastros

| Cadastro | O que é |
|---|---|
| Transportadora | Empresa proprietária das caçambas |
| Compradora | Empresa que compra o material. Está ligada a uma transportadora e tem sua própria lista de materiais |
| Material | O que a caçamba carrega. Pertence a uma compradora |
| Subcontratada | Empresa externa que enche as caçambas |
| Local | Posição física no pátio, com uma função |
| Caçamba | Recipiente numerado, com tipo, tara padrão e transportadora proprietária |

Funções de local:

| Função | Uso |
|---|---|
| `VAZIAS_GIRO` | Caçambas vazias de giro, prontas para sair |
| `FIXAS` | Baias onde ficam as caçambas fixas |
| `CHEIAS_VENDA` | Caçambas cheias aguardando venda |
| `MISTO` | Uso variado: recebe cheias para venda e caçambas em enchimento |
| `FORA_OPERACAO` | Caçambas coletadas, que saíram do pátio |

Tipos de recipiente: poli ecológica, poli convencional, roll-on ecológica e roll-on reta.

**Em vigor**, ao alterar cadastros:

| Código | HTTP | Motivo |
|---|---|---|
| `CACAMBA_EM_USO` | 409 | Tipo, perfil de uso e proprietário só mudam com a caçamba vazia no pátio |
| `LOCAL_EM_USO` | 409 | O local tem caçamba e não pode ser desativado, nem mudar para uma função que não aceita as que estão nele |
| `UNIDADE_EXTERNA_EM_USO` | 409 | A subcontratada tem caçamba e não pode ser desativada |
| `SUBCONTRATADA_INATIVA` | 422 | Caçamba nova não pode começar em subcontratada inativa |
| `CACAMBA_SOMENTE_FIXA` | 422 | Caçamba somente-fixa não pode começar em subcontratada |

A caçamba cadastrada direto em um local do pátio segue as regras da movimentação interna para uma caçamba vazia, com os mesmos códigos (por exemplo, `LOCAL_INATIVO` e `LOCAL_INADEQUADO`).

## 2. Caçamba

**Em vigor**

- Tem um **status de carga**: `VAZIA`, `EM_ENCHIMENTO`, `CHEIA_P_VENDA` ou `COLETADA`.
- Está em **um local do pátio ou em uma subcontratada, nunca nos dois**.
- Coerência entre status e posição:
  - `COLETADA` só em local de fora de operação, e só ela fica lá;
  - em subcontratada, apenas `EM_ENCHIMENTO`;
  - `VAZIA` apenas em local de vazias de giro;
  - `CHEIA_P_VENDA` apenas em local de cheias ou misto. A exceção é a fixa substituída na troca de fixas: ela continua na baia (local de fixas) onde estava, cheia para venda, até ser vendida.
- Pode estar **bloqueada**, e somente se estiver `CHEIA_P_VENDA`. Ela fica bloqueada quando volta da subcontratada com divergência de peso acima da tolerância (veja Retorno cheia), e a API mostra isso no campo `bloqueada`. A correção da NF libera a caçamba quando a divergência volta para dentro da tolerância (veja Correção de NF). Enquanto estiver bloqueada, ela não pode ser vendida (veja Venda / coleta).

**Perfil de uso**

- `GIRO_SUBCONTRATADA`: vai e volta das subcontratadas e pode ser coletada. É o perfil da grande maioria.
- `SOMENTE_FIXA`: uso exclusivo em baia do pátio. Nunca vai a subcontratada e só ocupa baias do material a que se destina. Quando volta da compradora, entra direto na baia, no lugar de outra somente-fixa (veja Troca de fixas).

**Fixa é uma situação, não um tipo.** Uma caçamba de giro está "fixa" quando ocupa uma baia do pátio (local de fixas ou misto, em enchimento). Ela entra na baia quando volta da compradora, no lugar da fixa que estava lá, e assume o local e o material dela (veja Troca de fixas). O perfil de uso não muda: depois de coletada, ela volta vazia como giro e pode ser enviada a uma subcontratada normalmente.

## 3. Material

**Em vigor (cadastro)**

- A escolha do material é sempre feita em uma **lista fechada**.
- Alguns materiais não podem ir em caçamba poli (ficam só em roll-on).
- Um material pode ser **vendido com outro nome** (por exemplo, sua versão contaminada). Essa regra é cadastrada em `regrasColeta`.

**Em vigor (saída vazia)**

- O material precisa pertencer a uma compradora ligada à transportadora proprietária da caçamba, e o material e a compradora precisam estar ativos.
- Material que só pode ir em roll-on é recusado para caçamba poli.
- A caçamba **não perde o material ao ir para a subcontratada**: ela sai já com ele.

**Em vigor (retorno cheia)**

- O material do retorno é o da saída. A caçamba que veio da importação sem material só retorna se o material for informado.
- Se o operador escolher outro material, ele passa pelas mesmas conferências da saída (ativo, compradora ativa, do proprietário da caçamba e roll-on em caçamba poli) e o sistema avisa que o material mudou. O material da saída não é conferido de novo.

**Em vigor (venda/coleta)**

- A caçamba só fica sem material quando é coletada: a venda/coleta tira o material dela.
- O material que a caçamba já leva não é conferido de novo. Se o operador informar outro, ele passa pelas mesmas conferências da saída e, se a caçamba tinha material registrado, o sistema avisa que ele mudou.
- Se o material tem regra de coleta (nome de venda), a venda é registrada com esse nome e o sistema avisa.

**Em vigor (retorno da compradora)**

- Quando volta para as vazias de giro, a caçamba continua sem material.
- Na troca de fixas, ela assume o material da fixa substituída, sem escolha do operador. Esse material passa pelas mesmas conferências da saída, agora para a caçamba que chega: ativo, compradora ativa, compradora que atende o proprietário da caçamba que chega e roll-on em caçamba poli.

## 4. Pesagem

**Em vigor**

- Peso líquido = peso bruto − tara. Bruto e líquido são informados juntos, e o líquido nunca é negativo.
- Cada movimentação grava a tara usada naquela viagem.

**Em vigor (saída vazia)**

- A tara da viagem começa com a tara cadastrada da caçamba e pode ser ajustada na própria movimentação, sem alterar o cadastro. Aceita até 2 casas decimais, de 0,01 a 100.000 kg.

**Em vigor (retorno cheia)**

- O peso bruto é informado e o líquido é calculado pelo sistema (bruto − tara). O líquido precisa ser maior que zero.
- O peso líquido da NF da subcontratada também é informado, com até 2 casas decimais, de 0,01 a 100.000 kg.
- As contas de peso são feitas em centésimos de kg (números inteiros), para não acumular erro de arredondamento.

**Em vigor (correção de NF)**

- A correção não faz pesagem nova: o peso líquido considerado é o do retorno. O que muda é o peso e/ou o número da NF da subcontratada, e a divergência é recalculada com a mesma fórmula e a mesma tolerância.

**Em vigor (venda/coleta)**

- A pesagem é feita depois de escorrer o óleo. O peso bruto é informado e o líquido é calculado (bruto − tara). O líquido precisa ser maior que zero, e é isso que confirma a carga da caçamba que consta como vazia.
- A tara da viagem segue a regra da saída vazia: começa com a cadastrada e pode ser ajustada na própria movimentação, sem alterar o cadastro. Bruto e tara aceitam até 2 casas decimais, de 0,01 a 100.000 kg.
- A NF da venda guarda só o número: não há peso da NF nem divergência na venda.

**Em vigor (retorno da compradora)**

- A caçamba não é pesada quando volta vazia. A movimentação grava a tara cadastrada, e a API não aceita tara nem peso.
- Na troca de fixas, a movimentação da fixa substituída grava a tara cadastrada dela. A pesagem dela acontece depois, na venda/coleta.

**Definida**

- A tara cadastrada também poderá ser alterada, mantendo o histórico.

## 5. Operações

A **saída vazia**, o **retorno cheia**, a **correção de NF**, a **venda/coleta**, o **retorno da compradora** (com a **troca de fixas**) e o **histórico** estão em vigor. As demais operações são **definidas**: o banco já tem os campos necessários, e cada uma passa a valer quando for implementada.

### Saída vazia

**Em vigor.** `POST /api/movimentacoes/saida-vazia`.

- A caçamba precisa estar vazia em local de vazias de giro. Caçambas somente-fixas não saem.
- Informa-se a caçamba, a subcontratada e o **material**, obrigatório. Motorista, tara da viagem, data e hora e observação são opcionais. A tela poderá sugerir o material padrão da caçamba, mas a API sempre exige o material.
- Sem data e hora, vale o momento do lançamento. A data informada precisa ter fuso horário, não pode estar no futuro (há 5 minutos de tolerância para o relógio do aparelho) e não pode ser anterior à última movimentação da caçamba.
- A caçamba passa a ficar em enchimento na subcontratada, com o material informado. Assim se sabe o que está para voltar.
- Quem lançou é sempre o usuário do token de login, nunca um dado enviado no corpo da requisição.
- A gravação é uma única transação: a movimentação e a atualização da caçamba acontecem juntas ou não acontecem. A caçamba fica travada durante a operação, então dois lançamentos ao mesmo tempo para a mesma caçamba não passam os dois.

Quando o pedido é recusado, a resposta traz um `codigo` fixo, para a tela decidir o que mostrar. A tabela segue a ordem em que as verificações são feitas; se houver mais de um problema, vale o primeiro.

| Código | HTTP | Motivo |
|---|---|---|
| `CACAMBA_NAO_ENCONTRADA` | 404 | A caçamba informada não existe |
| `SUBCONTRATADA_NAO_ENCONTRADA`, `MATERIAL_NAO_ENCONTRADO` | 422 | O id informado no corpo não existe |
| `CACAMBA_SOMENTE_FIXA` | 422 | Caçamba somente-fixa não sai para subcontratada |
| `CACAMBA_JA_NA_SUBCONTRATADA` | 409 | A caçamba já está em uma subcontratada |
| `CACAMBA_NAO_ESTA_VAZIA` | 409 | A caçamba está em enchimento, cheia para venda ou coletada |
| `SUBCONTRATADA_INATIVA`, `MATERIAL_INATIVO`, `COMPRADORA_INATIVA` | 422 | O cadastro está inativo |
| `MATERIAL_DE_OUTRO_PROPRIETARIO` | 422 | A compradora do material não atende o proprietário da caçamba |
| `MATERIAL_SO_ROLL_ON` | 422 | Material só de roll-on em caçamba poli |
| `DATA_NO_FUTURO` | 422 | A data informada está no futuro |
| `DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO` | 422 | A data é anterior à última movimentação da caçamba |

Erros de situação (a caçamba não está como a operação exige) devolvem 409; erros de regra ou de cadastro devolvem 422; dados malformados (campo ausente, tipo errado ou campo desconhecido) devolvem 400.

### Histórico

**Em vigor.** `GET /api/movimentacoes` lista as movimentações da mais recente para a mais antiga, com os filtros `cacambaId`, `subcontratadaId` e `tipoOperacao`, e paginação por `limite` (padrão 50, máximo 200) e `deslocamento`.

### Retorno cheia

**Em vigor.** `POST /api/movimentacoes/retorno-cheia`.

- A caçamba precisa estar **em enchimento em uma subcontratada**. Ela volta para o pátio, fica cheia para venda e deixa de estar na subcontratada.
- Obrigatórios: a caçamba, o **peso bruto**, o **número da NF** e o **peso líquido da NF** da subcontratada. O sistema calcula o peso líquido (bruto − tara). Opcionais: tara da viagem (sem ela, vale a tara cadastrada), material, local de destino, justificativa, motorista, data e hora e observação.
- **Material**: vale o da saída e pode ser trocado, e então o sistema avisa. Se a caçamba não tem material registrado, ele precisa ser informado.
- **Divergência** = |peso líquido pesado − peso líquido da NF| ÷ peso líquido da NF × 100, arredondada a 2 casas (a metade sobe). A tolerância é a configurada pela empresa (sem configuração, vale `TOLERANCIA_PESO_PERCENT`, padrão 4%) e é comparada com a divergência já arredondada, que é a gravada e a mostrada: exatamente 4,00% ainda está dentro; 4,01% passa da tolerância.
- Se a divergência passar da tolerância, exige-se uma **justificativa** e a caçamba fica **bloqueada** até a correção da NF (veja Correção de NF).
- A empresa pode **desligar a comparação de peso**: nesse caso o retorno não bloqueia nem exige justificativa, e a correção de NF libera a caçamba. Desligar não libera sozinho as que já estavam bloqueadas.
- **Local de destino**: deve ser informado, estar ativo e ser de cheias ou misto. A única exceção é a caçamba bloqueada sem local informado, que vai para o único local misto ativo; se não houver nenhum ou houver mais de um, o local passa a ser obrigatório.
- Data e hora, quem lançou e a gravação em uma única transação, com a caçamba travada, seguem as mesmas regras da saída vazia.
- A resposta traz a movimentação, a caçamba como ficou e uma lista de **avisos**: o retorno foi aceito, mas a tela deve mostrá-los.
- A divergência é calculada somente no retorno cheia e na correção de NF.

Avisos (não impedem o retorno):

| Código | Quando |
|---|---|
| `MATERIAL_DIFERENTE_DA_SAIDA` | A caçamba voltou com material diferente do da saída |
| `CACAMBA_BLOQUEADA` | A divergência passou da tolerância e a caçamba ficou bloqueada |

Erros, na ordem em que as verificações são feitas (se houver mais de um problema, vale o primeiro):

| Código | HTTP | Motivo |
|---|---|---|
| `CACAMBA_NAO_ENCONTRADA` | 404 | A caçamba informada não existe |
| `MATERIAL_NAO_ENCONTRADO`, `LOCAL_NAO_ENCONTRADO` | 422 | O id informado no corpo não existe |
| `CACAMBA_NAO_ESTA_NA_SUBCONTRATADA` | 409 | A caçamba está no pátio, então não há retorno a registrar |
| `CACAMBA_NAO_ESTA_EM_ENCHIMENTO` | 409 | A caçamba está em uma subcontratada, mas não consta como em enchimento |
| `MATERIAL_OBRIGATORIO` | 422 | A caçamba não tem material registrado e nenhum foi informado |
| `MATERIAL_INATIVO`, `COMPRADORA_INATIVA` | 422 | O material escolhido, ou sua compradora, está inativo |
| `MATERIAL_DE_OUTRO_PROPRIETARIO` | 422 | A compradora do material escolhido não atende o proprietário da caçamba |
| `MATERIAL_SO_ROLL_ON` | 422 | Material escolhido só de roll-on em caçamba poli |
| `PESO_LIQUIDO_INVALIDO` | 422 | O peso bruto não é maior que a tara |
| `DATA_NO_FUTURO` | 422 | A data informada está no futuro |
| `DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO` | 422 | A data é anterior à última movimentação da caçamba |
| `JUSTIFICATIVA_OBRIGATORIA` | 422 | A divergência passou da tolerância e não há justificativa |
| `LOCAL_INATIVO` | 422 | O local de destino está inativo |
| `LOCAL_NAO_RECEBE_CHEIA` | 422 | O local de destino não é de cheias nem misto |
| `LOCAL_DESTINO_OBRIGATORIO` | 422 | Nenhum local foi informado e não há destino padrão |

Dados malformados (campo ausente, tipo errado, mais de 2 casas decimais, peso fora de 0,01 a 100.000 kg, peso da NF zero ou negativo, campo desconhecido) devolvem 400, como na saída vazia.

### Correção de NF

**Em vigor.** `POST /api/movimentacoes/correcao-nf`.

- Vale só para a caçamba **bloqueada** por divergência de peso, e corrige a NF da **subcontratada**, a do retorno. A NF da venda é outra e não passa por aqui.
- Obrigatória: a caçamba. Opcionais: o **número** correto da NF, o **peso líquido** correto da NF (até 2 casas decimais, de 0,01 a 100.000 kg), justificativa, data e hora e observação. O que não vier continua como está. É recusado quando nada muda (número e peso iguais aos atuais, ou nenhum dos dois informado): não há o que corrigir.
- **Não há pesagem nova.** A divergência é recalculada com o peso líquido que já foi pesado no retorno: |peso líquido pesado − peso líquido da NF corrigida| ÷ peso líquido da NF corrigida × 100, com o mesmo arredondamento e a mesma tolerância do retorno cheia (4,00% ainda está dentro).
- **Dentro da tolerância**, a caçamba é **liberada**: deixa de estar bloqueada e continua no mesmo local e com o mesmo status.
- **Acima da tolerância**, a correção é aceita e a caçamba **continua bloqueada**, mas a **justificativa é obrigatória**. Isso vale também quando só o número da NF é corrigido e a caçamba continua bloqueada.
- Pode haver várias correções seguidas enquanto a caçamba estiver bloqueada: cada uma parte da NF que ficou valendo na anterior.
- A correção é uma **movimentação nova**, e o retorno original não é alterado. O registro traz a NF depois da correção (número, peso e divergência recalculada), mesmo no que não mudou, e a tara do retorno. Não traz peso bruto nem líquido, porque a pesagem continua só no retorno. A subcontratada é a que emitiu a NF (a do retorno) e o material é o da caçamba.
- Data e hora, quem lançou e a gravação em uma única transação, com a caçamba travada, seguem as mesmas regras da saída vazia. Se duas correções chegam ao mesmo tempo para a mesma caçamba, a segunda espera a primeira e parte do resultado dela: se a primeira liberou a caçamba, a segunda é recusada.
- A resposta traz a movimentação, a caçamba como ficou e um aviso com o desfecho.

Avisos (a resposta traz sempre um deles):

| Código | Quando |
|---|---|
| `CACAMBA_LIBERADA` | A divergência caiu para dentro da tolerância e a caçamba foi liberada |
| `CACAMBA_CONTINUA_BLOQUEADA` | A divergência continua acima da tolerância e a caçamba continua bloqueada |

Erros, na ordem em que as verificações são feitas (se houver mais de um problema, vale o primeiro):

| Código | HTTP | Motivo |
|---|---|---|
| `CACAMBA_NAO_ENCONTRADA` | 404 | A caçamba informada não existe |
| `CACAMBA_NAO_ESTA_BLOQUEADA` | 409 | A caçamba não está bloqueada, então não há NF a corrigir (inclui a que já foi liberada) |
| `CACAMBA_BLOQUEADA_SEM_RETORNO` | 409 | A caçamba está bloqueada, mas não há retorno registrado com a NF (situação que não deveria existir) |
| `CORRECAO_SEM_ALTERACAO` | 422 | O número e o peso informados são iguais aos atuais, ou nenhum foi informado |
| `DATA_NO_FUTURO` | 422 | A data informada está no futuro |
| `DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO` | 422 | A data é anterior à última movimentação da caçamba |
| `JUSTIFICATIVA_OBRIGATORIA` | 422 | A divergência continua acima da tolerância e não há justificativa |

Dados malformados (campo ausente, tipo errado, mais de 2 casas decimais, peso fora de 0,01 a 100.000 kg, campo desconhecido) devolvem 400. A correção não aceita peso bruto, tara, material, local nem motorista: ela não pesa de novo nem move a caçamba.

### Venda / coleta

**Em vigor.** `POST /api/movimentacoes/venda-coleta`.

- Vale para a caçamba **cheia para venda**, para a **fixa em enchimento na baia** (que também é vendida cheia, inclusive na troca de fixas) e para a caçamba de **giro que enche no próprio pátio e segue registrada como vazia**. Nesta última, a pesagem confirma a carga: o peso líquido precisa ser maior que zero. A caçamba somente-fixa que consta como vazia não é vendida.
- A caçamba **bloqueada** por divergência de peso não pode ser vendida: primeiro se corrige a NF da subcontratada (veja Correção de NF) e, liberada a caçamba, a venda é aceita.
- Obrigatórios: a caçamba, o **material** e o **peso bruto**. Opcionais: tara da viagem (sem ela, vale a tara cadastrada), número da NF da venda, local de destino, motorista, data e hora e observação. A tela poderá preencher o material com o da caçamba, mas a API sempre exige o material.
- A pesagem é feita depois de escorrer o óleo, e o sistema calcula o peso líquido (bruto − tara).
- **Material**: o que a caçamba já leva não é conferido de novo. Outro material informado passa pelas conferências da saída (ativo, compradora ativa, do proprietário da caçamba e roll-on em caçamba poli) e, se a caçamba tinha material registrado, o sistema avisa que ele mudou. A caçamba que consta como vazia não tem material registrado, então o informado é conferido sem esse aviso. Se o material tem regra de coleta (nome de venda), a venda é registrada com esse nome e o sistema avisa.
- **NF da venda**: é a nota da compradora, **diferente** da NF da subcontratada. Só o número é guardado, sem peso da NF, divergência nem justificativa, e ele pode ser informado depois. Sem o número, a venda é registrada como **NF pendente** e a tela recebe um aviso.
- **Local de destino**: se informado, deve estar ativo e ser de fora de operação. Sem local, a caçamba vai para o único local de fora de operação ativo; se não houver nenhum ou houver mais de um, o local passa a ser obrigatório.
- A caçamba passa a `COLETADA`, vai para o local de fora de operação e **fica sem material**. A movimentação guarda o local de onde ela saiu, o material vendido, a tara usada e os pesos bruto e líquido.
- Data e hora, quem lançou e a gravação em uma única transação, com a caçamba travada, seguem as mesmas regras da saída vazia. Dois lançamentos ao mesmo tempo para a mesma caçamba não passam os dois: o segundo encontra a caçamba já coletada e é recusado.
- A resposta traz a movimentação, a caçamba como ficou e uma lista de **avisos**: a venda foi aceita, mas a tela deve mostrá-los.

Avisos (não impedem a venda):

| Código | Quando |
|---|---|
| `MATERIAL_DIFERENTE_DO_DA_CACAMBA` | A caçamba tinha material registrado e a venda informa outro |
| `MATERIAL_COM_NOME_DE_VENDA` | O material tem regra de coleta e a venda foi registrada com o nome de venda |
| `NF_PENDENTE` | A venda foi registrada sem o número da NF |

Erros, na ordem em que as verificações são feitas (se houver mais de um problema, vale o primeiro):

| Código | HTTP | Motivo |
|---|---|---|
| `CACAMBA_NAO_ENCONTRADA` | 404 | A caçamba informada não existe |
| `MATERIAL_NAO_ENCONTRADO`, `LOCAL_NAO_ENCONTRADO` | 422 | O id informado no corpo não existe |
| `CACAMBA_AINDA_NA_SUBCONTRATADA` | 409 | A caçamba está em uma subcontratada: o retorno vem antes da venda |
| `CACAMBA_JA_COLETADA` | 409 | A caçamba já foi coletada e está fora de operação |
| `CACAMBA_BLOQUEADA_PARA_VENDA` | 409 | A caçamba está bloqueada por divergência de peso: a NF da subcontratada precisa ser corrigida antes |
| `CACAMBA_SOMENTE_FIXA` | 422 | Caçamba somente-fixa que consta como vazia |
| `MATERIAL_INATIVO`, `COMPRADORA_INATIVA` | 422 | O material escolhido, ou sua compradora, está inativo |
| `MATERIAL_DE_OUTRO_PROPRIETARIO` | 422 | A compradora do material escolhido não atende o proprietário da caçamba |
| `MATERIAL_SO_ROLL_ON` | 422 | Material escolhido só de roll-on em caçamba poli |
| `PESO_LIQUIDO_INVALIDO` | 422 | O peso bruto não é maior que a tara |
| `DATA_NO_FUTURO` | 422 | A data informada está no futuro |
| `DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO` | 422 | A data é anterior à última movimentação da caçamba |
| `LOCAL_INATIVO` | 422 | O local de destino está inativo |
| `LOCAL_NAO_RECEBE_COLETADA` | 422 | O local de destino não é de fora de operação |
| `LOCAL_DESTINO_OBRIGATORIO` | 422 | Nenhum local foi informado e não há um único local de fora de operação ativo |

Dados malformados (campo ausente, tipo errado, mais de 2 casas decimais, peso fora de 0,01 a 100.000 kg, campo desconhecido) devolvem 400. A venda não aceita peso líquido, peso da NF, justificativa nem subcontratada: o líquido é calculado e a NF da venda guarda só o número.

### Preenchimento da NF da venda

**Em vigor.** `PATCH /api/movimentacoes/:id/nf-venda`. Perfis permitidos: `ADMIN`, `CONTROLE` e `LOGISTICA` (`AUDITOR` recebe `403`).

- Alvo deve ser uma movimentação existente (`404` `MOVIMENTACAO_NAO_ENCONTRADA`) do tipo `VENDA_COLETA` (`409` `MOVIMENTACAO_NAO_E_VENDA`) com `numeroNf IS NULL` (`409` `NF_VENDA_JA_PREENCHIDA`).
- Preenche `numeroNf` e grava quem preencheu (`nfPreenchidaPorId`) e quando (`nfPreenchidaEm`), sem alterar peso, material, compradora, `usuarioId` original nem o estado atual da caçamba.
- Executa sob trava `for('update')` na movimentação para impedir preenchimento duplo concorrente (`409` na segunda tentativa).

### Correção da NF da venda

**Em vigor.** `PATCH /api/movimentacoes/:id/nf-venda/correcao`, com `numeroNf` e `justificativa` (5 a 1000 caracteres). Perfis permitidos: `ADMIN` e `CONTROLE`.

- Vale para a `VENDA_COLETA` não estornada que já tem NF, inclusive depois que a caçamba voltou. NF ainda pendente devolve `409` `NF_VENDA_PENDENTE`; número igual ao atual, `422` `CORRECAO_SEM_ALTERACAO`.
- Muda só o número, quem o informou e quando. Peso, material, compradora e caçamba não mudam.
- O número anterior, o novo e a justificativa ficam na auditoria (`NF_VENDA_CORRIGIDA`). Executa sob a mesma trava do preenchimento.

### Retorno da compradora

**Em vigor.** `POST /api/movimentacoes/retorno-compradora`.

- Vale só para a caçamba **coletada**: a compradora a devolve vazia. Ela pode voltar para as vazias de giro ou entrar direto numa baia, pela troca de fixas (veja abaixo).
- Obrigatória: a caçamba. Opcionais: a **caçamba substituída** (troca de fixas) **ou** o local de destino (volta para as vazias), nunca os dois; motorista, data e hora e observação.
- **Não há pesagem**: a movimentação grava a tara cadastrada da caçamba (veja Pesagem).
- **Volta para as vazias**: a caçamba passa a `VAZIA`, sem material, no local de vazias informado. Sem local, vai para o único local de vazias ativo; se não houver nenhum ou houver mais de um, o local passa a ser obrigatório. O local informado precisa estar ativo e ser de vazias; um local de fixas ou misto é recusado, com a explicação de que a entrada na baia é pela troca de fixas.
- A caçamba de giro só entra na baia pela troca, com a substituída informada: sem ela, volta para as vazias, mesmo que exista uma única fixa que ela poderia substituir.
- A caçamba **somente-fixa** nunca volta para as vazias: ela sempre entra pela troca. Sem substituída e sem local informados, o sistema escolhe a fixa substituída quando existe **uma única** fixa que ela pode substituir, e avisa; com nenhuma ou mais de uma, a substituída é obrigatória.
- Uma venda registrada com NF pendente não impede o retorno da caçamba: a NF da venda e a volta da caçamba são independentes.
- Data e hora, quem lançou e a gravação em uma única transação seguem as mesmas regras da saída vazia. Na troca, as duas caçambas ficam travadas durante a operação, e as datas não podem ser anteriores à última movimentação de nenhuma delas.
- A resposta traz a movimentação, a caçamba como ficou, uma lista de **avisos** e, na troca, a movimentação e a situação da fixa substituída (`substituida`; nulo na volta para as vazias).

### Troca de fixas

**Em vigor**, como parte do retorno da compradora.

- A compradora traz a caçamba vazia antes de levar a cheia: a vazia entra na baia, e a fixa que estava lá ainda vai ser pesada e coletada. Por isso a troca é registrada **na chegada da vazia**, informando qual fixa ela substitui.
- A substituída precisa ser uma fixa **em enchimento numa baia** (local de fixas ou misto), com material registrado.
- A caçamba que chega **assume o local e o material** da substituída e fica em enchimento. A **substituída passa a cheia para venda**, no mesmo local e com o mesmo material, e é vendida depois pela venda/coleta normal, com a pesagem do dia.
- A troca é só entre caçambas do **mesmo tipo** (roll-on ecológica com roll-on ecológica, e assim por diante) e do **mesmo perfil**: somente-fixa só com somente-fixa, giro só com giro.
- Cada troca envolve uma caçamba que chega e uma fixa substituída. São duas movimentações, ligadas pelo mesmo identificador de grupo (`grupoTrocaId`): o `RETORNO_COMPRADORA` da que chega e a `TROCA_FIXA` da substituída. Se chegam três caçambas, são três trocas.
- A venda posterior da fixa substituída é uma venda comum e não leva o identificador da troca.
- `GET /api/movimentacoes/retorno-compradora/fixas-substituiveis?cacambaId=` lista as fixas que a caçamba coletada pode substituir, com a mesma conferência do lançamento: toda fixa da lista é aceita na troca.

Avisos (não impedem o retorno):

| Código | Quando |
|---|---|
| `SUBSTITUIDA_ESCOLHIDA_PELO_SISTEMA` | A caçamba é somente-fixa e o sistema escolheu a única fixa que ela podia substituir |
| `FIXA_SUBSTITUIDA_CHEIA_PARA_VENDA` | Troca registrada: a fixa substituída ficou cheia para venda |

Erros, na ordem em que as verificações são feitas (se houver mais de um problema, vale o primeiro):

| Código | HTTP | Motivo |
|---|---|---|
| `CACAMBA_NAO_ENCONTRADA` | 404 | A caçamba informada não existe |
| `CACAMBA_SUBSTITUIDA_NAO_ENCONTRADA`, `LOCAL_NAO_ENCONTRADO` | 422 | O id informado no corpo não existe |
| `CACAMBA_NAO_ESTA_COLETADA` | 409 | A caçamba não está coletada, então não há retorno a registrar |
| `CACAMBA_SUBSTITUIDA_OBRIGATORIA` | 422 | A caçamba é somente-fixa e não há uma única fixa que ela possa substituir |
| `CACAMBA_SUBSTITUIDA_NAO_ESTA_NA_BAIA` | 409 | A substituída não é uma fixa em enchimento num local de fixas ou misto |
| `CACAMBA_SUBSTITUIDA_SEM_MATERIAL` | 409 | A substituída não tem material registrado para a que chega assumir |
| `PERFIL_DIFERENTE_DA_SUBSTITUIDA` | 422 | Somente-fixa e giro não trocam entre si |
| `TIPO_DIFERENTE_DA_SUBSTITUIDA` | 422 | As duas caçambas não são do mesmo tipo |
| `MATERIAL_INATIVO`, `COMPRADORA_INATIVA` | 422 | O material da substituída, ou sua compradora, está inativo |
| `MATERIAL_DE_OUTRO_PROPRIETARIO` | 422 | A compradora do material da substituída não atende o proprietário da caçamba que chega |
| `MATERIAL_SO_ROLL_ON` | 422 | Material da substituída só de roll-on, e a caçamba que chega é poli |
| `LOCAL_INATIVO` | 422 | A baia da substituída está inativa |
| `DATA_NO_FUTURO` | 422 | A data informada está no futuro |
| `DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO` | 422 | A data é anterior à última movimentação da caçamba ou, na troca, da substituída |
| `LOCAL_INATIVO` | 422 | O local de destino está inativo |
| `LOCAL_NAO_RECEBE_VAZIA` | 422 | O local de destino não é de vazias |
| `LOCAL_DESTINO_OBRIGATORIO` | 422 | Nenhum local foi informado e não há um único local de vazias ativo |

Dados malformados (campo ausente, tipo errado, campo desconhecido, substituída e local informados juntos) devolvem 400. O retorno não aceita material, tara, peso, NF nem justificativa.

A lista de fixas substituíveis devolve 404 (`CACAMBA_NAO_ENCONTRADA`) para caçamba inexistente, 409 (`CACAMBA_NAO_ESTA_COLETADA`) para a que não está coletada e 400 sem um `cacambaId` válido.

### Movimentação interna

Muda a caçamba de um local para outro do pátio (`POST /api/movimentacoes/interna`), sem alterar peso, material, `statusCarga` nem `bloqueada`. Perfis permitidos: `ADMIN`, `CONTROLE` e `LOGISTICA`.

- Só vale para caçamba no pátio: recusa com `409` se estiver em subcontratada (`CACAMBA_NA_SUBCONTRATADA`), coletada (`CACAMBA_COLETADA`) ou sem local (`CACAMBA_SEM_LOCAL`).
- O local de destino precisa existir (`LOCAL_NAO_ENCONTRADO`), estar ativo (`LOCAL_INATIVO`), ser diferente do atual (`MESMO_LOCAL`) e compatível com a situação da caçamba (`LOCAL_INADEQUADO`):
  - `VAZIA` → `VAZIAS_GIRO` ou `MISTO`
  - `CHEIA_P_VENDA` (inclusive bloqueada) → `CHEIAS_VENDA` ou `MISTO`
  - `EM_ENCHIMENTO` (fixa na baia) → `FIXAS` ou `MISTO`
- Valida a data (`DATA_NO_FUTURO`, `DATA_ANTERIOR_A_ULTIMA_MOVIMENTACAO`), grava movimentação `MOVIMENTACAO_INTERNA` com `taraKg = taraPadraoKg` e incrementa `versaoBackend` sob trava `for('update')`.

### Estorno

**Em vigor.** `POST /api/movimentacoes/:id/estorno` (exibido na interface como **"Desfazer lançamento"**). Perfis permitidos: `ADMIN` e `CONTROLE` (`LOGISTICA` e `AUDITOR` recebem `403`).

- Movimentações **nunca são apagadas** (`DELETE`). O estorno grava uma nova movimentação do tipo `ESTORNO` vinculada via `estornaMovimentacaoId` (com índice único impedindo estorno duplo) e justificativa obrigatória (5–1000 caracteres).
- Apenas a **última movimentação não estornada** da caçamba pode ser estornada (`409` `APENAS_ULTIMA_MOVIMENTACAO_PODE_SER_ESTORNADA`, `MOVIMENTACAO_JA_ESTORNADA`, `MOVIMENTACAO_E_ESTORNO`).
- O estorno é recusado (`409` `ESTORNO_DESTINO_INDISPONIVEL`) se o local ou a unidade para onde a caçamba voltaria foi desativado, ou se o local mudou para uma função incompatível: reative ou ajuste o cadastro antes.
- Estornar a venda reabre a programação de coleta que ela concluiu; se a caçamba deixar de estar cheia e liberada, a coleta agendada é cancelada.
- Movimentação estornada não recebe NF e não limita a data do relançamento.
- Restaura exatamente o estado anterior da caçamba (`localId`, `subcontratadaId`, `statusCarga`, `materialAtualId`, `bloqueada`) a partir do snapshot `estadoAnteriorCacamba` gravado na movimentação original e incrementa `versaoBackend`.
- Se a movimentação pertencer a um `grupoTrocaId` (troca de fixas), estorna o par atomicamente sob lock `for('update')` ordenado por `cacambas.id` (previne deadlock), exigindo que ambas sejam a última movimentação válida de suas respectivas caçambas.

### Envio repetido

**Em vigor.** Os `POST` de movimentação e a abertura de chamado de suporte aceitam o cabeçalho opcional `Idempotency-Key` (8 a 64 letras, números, `_` ou `-`; fora disso, 400). Repetir o envio com a mesma chave devolve o primeiro resultado, sem gravar de novo. Usar a mesma chave em um envio diferente devolve 409 (`CHAVE_IDEMPOTENCIA_REUTILIZADA`).

## 6. Situação exibida e painel

**Em vigor.** O painel (`GET /api/dashboard/resumo`) mostra o total de caçambas e as quantidades por status de carga, por local, por subcontratada, por proprietário e as cheias para venda por material. O estoque por subcontratada (`GET /api/dashboard/subcontratadas`) lista, para cada uma, quantas caçambas há, quais números e com qual material.

As caçambas paradas são contadas desde a última movimentação de cada uma, e as coletadas não entram. Quando a lista vem cortada pelo limite, o total informado continua sendo o real.

**Definida.** Para cada caçamba o sistema derivará uma situação, usada para exibição e cores:

- vazia;
- em enchimento na subcontratada (com o material);
- fixa na baia (com o material);
- cheia vinda da subcontratada;
- cheia programada para coleta;
- bloqueada por divergência;
- coletada, com a marcação **NF pendente** quando a venda ainda não tem nota.

O painel também passará a mostrar as caçambas fixas, calculadas como as que estão no pátio em enchimento, agrupadas por material, e o total de vendas sem NF.

**Exportação (em vigor).** A planilha de movimentações exige o período (`de` e `ate`); a data inicial posterior à final devolve 422 (`PERIODO_INVALIDO`). Acima do limite de linhas da empresa a exportação é recusada com 422 (`LIMITE_LINHAS_EXPORTACAO_EXCEDIDO`), nunca cortada.

## 7. Decisões de projeto

- O sistema não exige conferência física periódica do pátio. A pesagem na venda é a salvaguarda de consistência.
- Quatro perfis de usuário:
  - `ADMIN`: tudo, inclusive usuários e configurações;
  - `CONTROLE`: todos os lançamentos, estorno, programações e exportações;
  - `LOGISTICA`: lançamentos, exceto correção de NF e estorno;
  - `AUDITOR`: somente consulta, com exportações e trilha de auditoria.

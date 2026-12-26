# Decisões técnicas

Registro das escolhas de arquitetura e do motivo de cada uma.

## Banco de dados como fonte única da verdade

Todo o estado das caçambas e das movimentações está no PostgreSQL. O Google Sheets e o Excel serão apenas espelho e exportação, de uma via, sem edição que volte para o sistema. Isso evita duas versões da mesma informação.

## Integridade garantida pelo próprio banco

As regras que não podem ser violadas estão como restrições no schema, e não só no código da aplicação:

- uma caçamba está em um local **ou** em uma subcontratada, nunca nos dois;
- só uma caçamba cheia para venda pode estar bloqueada;
- o peso líquido é sempre bruto menos tara e nunca negativo;
- o peso da nota fiscal, quando existe, é positivo, e a divergência só existe com ele.

Pesos usam `numeric(10,2)`, sem arredondamento de ponto flutuante.

## Drizzle ORM e migrações SQL versionadas

O schema é código TypeScript e cada mudança gera uma migração SQL revisável, guardada em `backend/drizzle/`. Migrações já aplicadas não são editadas. Mudar valores de um enum com dados existentes exige ajuste manual do SQL (a migração `0003` é o exemplo).

## NestJS 12, Node 26.15.1 ou superior

Os pacotes do NestJS 12 são ESM. O aplicativo é compilado para CommonJS com `module` e `moduleResolution` em `nodenext`, e o Node 26.15.1 (assim como o 22.12 em diante) carrega pacotes ESM com `require` sem opções adicionais. A versão mínima está fixada em `>=26.15.1` em `engines` por conta das correções de segurança da linha 26.

## Vitest em vez de Jest

O Jest 30 com `ts-jest` não carrega os pacotes ESM do NestJS 12 nessa configuração. O Vitest, com o compilador SWC (que preserva os metadados dos decorators), executa testes que montam módulos do Nest com injeção de dependência.

## Autenticação

- Token opaco e aleatório, não JWT: o banco guarda só o SHA-256 dele, junto da sessão. A sessão expira em 12 horas ou após 2 horas sem uso e pode ser revogada na hora.
- Trocar ou redefinir a senha encerra as sessões abertas do usuário.
- O usuário é recarregado do banco a cada requisição, então desativar um usuário vale imediatamente.
- Senhas com bcrypt (custo 12), mínimo de 12 caracteres.
- Para e-mails inexistentes o login também executa uma comparação de hash, de modo que o tempo de resposta não revela quais e-mails existem.
- Limite de requisições por IP, mais restrito no login e na troca de senha.

## Movimentações imutáveis

Movimentações não são editadas nem apagadas. Um erro é corrigido por estorno, preservando o histórico. A única exceção é o número da NF da venda (veja abaixo). Cada movimentação grava a tara usada, de modo que alterar a tara cadastrada depois não muda registros antigos.

## Dados reais fora do repositório

Arquivos com dados reais (cadastros e caçambas) e o `.env` são ignorados pelo Git. O repositório contém somente dados fictícios de exemplo.

## Testes de integração em banco separado

Os testes que usam o banco rodam em um banco próprio (`DATABASE_URL_TEST`), criado e migrado automaticamente na primeira execução. Há três travas contra apagar dados reais: o nome precisa terminar em `_test`, não pode ser igual ao do banco real, e antes de qualquer limpeza o código confere o nome do banco conectado. Os testes de integração rodam um arquivo por vez, porque compartilham o mesmo banco. `npm run test:unit` executa só os que não precisam de banco.

## Regras de negócio como funções puras

As regras de cada operação de movimentação ficam em uma função pura (`regras/`), que recebe os dados já lidos e devolve a primeira regra violada ou, se o pedido é aceito, o que precisa ser gravado (no retorno cheia e na correção de NF, o peso líquido, a divergência e o bloqueio; na venda/coleta, o peso líquido, o material registrado e o local de destino). O serviço lê os dados, chama a função e grava. Assim as regras são testadas sem banco, e o serviço cuida só de ler e gravar.

## Gravação transacional e concorrência

Cada operação grava tudo em uma única transação. A linha da caçamba é travada (`SELECT ... FOR UPDATE`) antes de ser lida, de modo que dois lançamentos simultâneos para a mesma caçamba esperam um ao outro e o segundo já enxerga o resultado do primeiro. Caçambas diferentes não se bloqueiam.

## Erros de negócio com código estável

Toda recusa de regra devolve um campo `codigo` fixo (por exemplo, `CACAMBA_NAO_ESTA_VAZIA`), para a tela decidir o que mostrar sem depender do texto da mensagem. O status HTTP separa a causa: 409, a caçamba não está na situação que a operação exige; 422, o pedido contraria uma regra ou o cadastro; 400, dados malformados.

## Quem lançou vem do token

O usuário de cada movimentação é o do token de login. O corpo da requisição não aceita esse campo (campos desconhecidos são recusados), então não há como lançar em nome de outra pessoa.

## Pesos em centésimos e divergência decidida no valor arredondado

As contas de peso do retorno cheia, da correção de NF e da venda/coleta são feitas em centésimos de kg, números inteiros. Em ponto flutuante, `8,2 × 100` dá `819,9999999999999`, e um centésimo de diferença poderia mudar uma decisão de bloqueio. A divergência é arredondada a 2 casas (a metade sobe) e a tolerância é comparada com esse valor arredondado, que é o gravado e o mostrado na tela. Assim, o que o operador vê (4,00%) nunca contradiz o que o sistema decidiu (dentro da tolerância).

## Retorno cheia: o material da saída não é conferido de novo

Na saída, o material é conferido (ativo, compradora ativa, do proprietário, roll-on). No retorno, o material da saída não passa pelas conferências outra vez: ele já foi aceito, e travar a volta de uma caçamba que já está cheia não corrigiria nada. Só o material escolhido pelo operador no retorno é conferido, e o sistema avisa quando ele difere do da saída.

## Local de destino sempre explícito

O retorno exige o local de destino. O sistema só escolhe sozinho quando a caçamba fica bloqueada e existe um único local misto ativo; com nenhum ou vários, pede o local. Assim, nenhuma caçamba aparece num lugar que o operador não indicou. Na venda/coleta, a mesma ideia: o sistema só escolhe sozinho quando existe um único local de fora de operação ativo. No retorno da compradora, quando existe um único local de vazias ativo.

## Avisos ao lado do sucesso

Algumas situações não impedem a operação, mas a tela precisa mostrá-las (material diferente do da saída, caçamba bloqueada, desfecho da correção de NF, venda registrada com nome de venda ou sem NF). A resposta de sucesso traz uma lista `avisos`, cada item com `codigo` e `mensagem`, em vez de misturar isso com os erros.

## Correção de NF: movimentação nova que guarda a NF vigente

A correção não edita o retorno: é uma movimentação nova, no mesmo histórico. Ela grava a NF **depois** da correção (número, peso e divergência recalculada), inclusive o que não mudou, de modo que cada registro mostra por si só a NF que passou a valer. A NF vigente de uma caçamba é a do último retorno ou da última correção dela, o que for mais recente. Por isso correções seguidas encadeiam, e o retorno de um ciclo novo passa a valer sobre as correções do ciclo anterior.

A correção também não pesa de novo. O peso bruto e o líquido continuam só no retorno, e o registro da correção leva a tara daquele retorno, sem somar pesagem duas vezes no histórico.

## Liberação por tolerância, não por igualdade

A caçamba é liberada quando a divergência recalculada fica dentro da tolerância, com a mesma regra do retorno (4,00% ainda passa). Exigir que o peso da NF fosse idêntico ao pesado manteria bloqueada uma caçamba que o retorno teria aceitado. Quando a divergência continua acima da tolerância, a correção é aceita, a caçamba continua bloqueada e a justificativa é obrigatória, porque a NF corrigida de verdade precisa ficar registrada mesmo que não resolva a divergência.

## Venda/coleta: a pesagem confirma a carga

A venda aceita a caçamba cheia para venda, a fixa em enchimento na baia e a de giro que enche no pátio e segue registrada como vazia. A fixa na baia é uma caçamba cheia a ser vendida, inclusive na troca de fixas, então não é recusada por estar em enchimento. A salvaguarda é a pesagem, e não o status registrado: o peso líquido (bruto − tara) precisa ser maior que zero. Assim, uma caçamba que consta como vazia mas está cheia na balança é vendida sem lançamento intermediário, e uma caçamba realmente vazia não sai como venda.

Duas situações continuam recusadas: a bloqueada, que só é vendida depois de corrigida a NF da subcontratada, e a somente-fixa que consta como vazia.

## Venda/coleta: o material é registrado com o nome de venda

O material que a caçamba já leva não é conferido de novo, pela mesma razão do retorno; só o que o operador escolhe agora passa pelas conferências. Quando o material tem regra de coleta (por exemplo, a versão contaminada), a movimentação grava o material com o nome de venda, que é o que sai e vai para a NF, e a resposta avisa. Fica registrado o que foi vendido, não o que a caçamba trazia.

## NF da venda pendente, preenchida por operação própria

O número da NF da venda é opcional, porque a nota da compradora nem sempre existe no dia da coleta, e exigir o número deixaria a caçamba carregada parada no pátio. Sem o número, a venda é registrada com o aviso `NF_PENDENTE`. O número é informado depois por uma operação própria, que aceita só a NF pendente. Se foi digitado errado, outra operação o corrige com justificativa: o estorno só desfaz a última movimentação da caçamba e não serviria depois que ela voltou. O número antigo fica na auditoria. A NF da venda guarda só o número: o peso é o da pesagem feita na coleta, então não há peso da NF nem divergência.

## Troca de fixas registrada na chegada da vazia

Na prática a compradora traz a caçamba vazia antes de levar a cheia, e a cheia ainda vai ser pesada. Por isso a troca não espera a venda: ela é registrada no retorno da compradora, informando a fixa que a vazia substitui. A que chega assume o local e o material da fixa, e a fixa passa a cheia para venda no mesmo local, onde ela de fato está. A venda continua sendo a venda/coleta normal, com a pesagem do dia. Assim o pátio mostra a situação real o tempo todo, e a troca não depende de duas operações lançadas ao mesmo tempo.

A fixa substituída recebe uma movimentação própria (`TROCA_FIXA`), ligada ao retorno pelo `grupoTrocaId`. Sem ela, a mudança de em enchimento para cheia para venda não ficaria no histórico, e o estorno não teria o que desfazer. O tipo é novo, e não uma movimentação interna, para que o histórico e os filtros separem a troca de uma simples mudança de local.

Fixa é situação: a caçamba de giro que entra na baia não muda de perfil e, coletada depois, volta como giro. A troca é só entre caçambas do mesmo tipo e do mesmo perfil, e o material da fixa é conferido para a caçamba que chega como na saída, porque é ela que passa a levá-lo.

## Escolha automática só para a somente-fixa

A caçamba somente-fixa nunca vai para as vazias, então sem substituída informada o sistema procura a fixa que ela pode substituir, com a mesma regra da troca. Ele só escolhe quando existe exatamente uma, e avisa; com nenhuma ou várias, pede a substituída. Para a caçamba de giro, voltar para as vazias é o caminho padrão, e a troca só acontece quando o operador indica a fixa: o sistema nunca troca uma fixa de giro por conta própria.

## A tela só oferece trocas que a API aceita

`GET /api/movimentacoes/retorno-compradora/fixas-substituiveis` usa a mesma função pura que o lançamento usa para conferir a substituída. A lista já vem filtrada por tipo, perfil, proprietário e material, e o operador escolhe numa lista fechada, sem digitar nada.

## Trava de mais de uma caçamba em ordem de id

Na troca, a transação trava as duas caçambas num único `SELECT ... FOR UPDATE`, sempre em ordem crescente de id. Duas operações simultâneas sobre as mesmas caçambas esperam uma pela outra em vez de travarem em círculo (deadlock), e depois da trava os dados são lidos de novo, para valer o que a operação anterior gravou.

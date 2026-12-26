import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CABECALHO_IDEMPOTENCIA, ChaveIdempotencia } from '../../common/idempotencia';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Perfis } from '../../common/decorators/perfis.decorator';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { CacambaResponseDto } from '../cacambas/dto/cacamba-response.dto';
import { MotoristaMascaraService } from '../configuracoes/motorista-mascara.service';
import { CorrecaoNfDto } from './dto/correcao-nf.dto';
import { EstornoDto } from './dto/estorno.dto';
import { FixasSubstituiveisQuery } from './dto/fixas-substituiveis.query';
import { ListarMovimentacoesQuery } from './dto/listar-movimentacoes.query';
import { MovimentacaoInternaDto } from './dto/movimentacao-interna.dto';
import {
  CorrecaoNfResponseDto,
  EstornoResponseDto,
  MovimentacaoInternaResponseDto,
  MovimentacaoResponseDto,
  PreencherNfVendaResponseDto,
  RetornoCheiaResponseDto,
  RetornoCompradoraResponseDto,
  SaidaVaziaResponseDto,
  VendaColetaResponseDto,
} from './dto/movimentacao-response.dto';
import { CorrigirNfVendaDto, MovimentacaoIdParamDto, PreencherNfVendaDto } from './dto/preencher-nf-venda.dto';
import { RetornoCheiaDto } from './dto/retorno-cheia.dto';
import { RetornoCompradoraDto } from './dto/retorno-compradora.dto';
import { SaidaVaziaDto } from './dto/saida-vazia.dto';
import { VendaColetaDto } from './dto/venda-coleta.dto';
import { MovimentacoesService } from './movimentacoes.service';

@ApiTags('movimentacoes')
@ApiHeader(CABECALHO_IDEMPOTENCIA)
@Controller('movimentacoes')
export class MovimentacoesController {
  constructor(
    private readonly service: MovimentacoesService,
    private readonly motoristaMascara: MotoristaMascaraService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Histórico de movimentações, da mais recente para a mais antiga, com filtros opcionais' })
  @ApiOkResponse({ type: MovimentacaoResponseDto, isArray: true })
  async listar(@Query() query: ListarMovimentacoesQuery, @CurrentUser() usuario: UsuarioAutenticado) {
    const lista = await this.service.listar(query);
    return this.motoristaMascara.aplicarEmRegistros(usuario, lista);
  }

  @Post('saida-vazia')
  @Perfis('ADMIN', 'CONTROLE', 'LOGISTICA')
  @ApiOperation({
    summary: 'Registra a saída de uma caçamba vazia para uma subcontratada',
    description:
      'O material é obrigatório e deve ser um dos aceitos para o proprietário da caçamba. ' +
      'A caçamba passa a "em enchimento" na subcontratada, já com esse material. ' +
      'Os erros de regra trazem o campo `codigo` (ex.: CACAMBA_NAO_ESTA_VAZIA).',
  })
  @ApiCreatedResponse({ type: SaidaVaziaResponseDto })
  @ApiBadRequestResponse({ description: 'Dados inválidos (campo ausente, tipo errado ou campo desconhecido)' })
  @ApiNotFoundResponse({ description: 'Caçamba não encontrada (CACAMBA_NAO_ENCONTRADA)' })
  @ApiConflictResponse({
    description: 'A caçamba não está em situação de sair: já está na subcontratada ou não está vazia',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'O pedido contraria uma regra: caçamba somente-fixa, subcontratada ou material inexistente/inativo, ' +
      'material que o proprietário não aceita, material só de roll-on em caçamba poli, data inválida',
  })
  saidaVazia(
    @Body() dto: SaidaVaziaDto,
    @CurrentUser() usuario: UsuarioAutenticado,
    @ChaveIdempotencia() chave?: string,
  ) {
    return this.service.registrarSaidaVazia(dto, usuario.id, undefined, chave);
  }

  @Post('retorno-cheia')
  @Perfis('ADMIN', 'CONTROLE', 'LOGISTICA')
  @ApiOperation({
    summary: 'Registra o retorno de uma caçamba cheia da subcontratada',
    description:
      'Informa o peso bruto, o número da NF e o peso líquido da NF; o líquido é calculado (bruto − tara). ' +
      'Se a divergência passar da tolerância, a justificativa é obrigatória e a caçamba fica bloqueada. ' +
      'O local de destino deve ser de cheias ou misto; só a caçamba bloqueada, sem local informado, vai para o ' +
      'único local misto ativo. O material é o da saída, salvo se outro for informado (o sistema avisa). ' +
      'Os erros de regra trazem o campo `codigo` (ex.: JUSTIFICATIVA_OBRIGATORIA).',
  })
  @ApiCreatedResponse({ type: RetornoCheiaResponseDto })
  @ApiBadRequestResponse({ description: 'Dados inválidos (campo ausente, tipo errado ou campo desconhecido)' })
  @ApiNotFoundResponse({ description: 'Caçamba não encontrada (CACAMBA_NAO_ENCONTRADA)' })
  @ApiConflictResponse({
    description:
      'A caçamba não está voltando de uma subcontratada (CACAMBA_NAO_ESTA_NA_SUBCONTRATADA, ' +
      'CACAMBA_NAO_ESTA_EM_ENCHIMENTO)',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'O pedido contraria uma regra: material ou local inexistente/inativo/inadequado, material obrigatório, ' +
      'pesagem inválida, justificativa ou local de destino obrigatórios, data inválida',
  })
  retornoCheia(
    @Body() dto: RetornoCheiaDto,
    @CurrentUser() usuario: UsuarioAutenticado,
    @ChaveIdempotencia() chave?: string,
  ) {
    return this.service.registrarRetornoCheia(dto, usuario.id, undefined, chave);
  }

  @Post('correcao-nf')
  @Perfis('ADMIN', 'CONTROLE')
  @ApiOperation({
    summary: 'Corrige a NF da subcontratada de uma caçamba bloqueada por divergência de peso',
    description:
      'Informe o número e/ou o peso líquido corretos da NF; o que não vier continua como está. A divergência é ' +
      'recalculada com o peso líquido que já foi pesado no retorno. Dentro da tolerância, a caçamba é liberada; ' +
      'acima dela, a correção é aceita, a caçamba continua bloqueada e a justificativa passa a ser obrigatória. ' +
      'O retorno original não é alterado: a correção fica registrada como uma nova movimentação. ' +
      'Os erros de regra trazem o campo `codigo` (ex.: CACAMBA_NAO_ESTA_BLOQUEADA).',
  })
  @ApiCreatedResponse({ type: CorrecaoNfResponseDto })
  @ApiBadRequestResponse({ description: 'Dados inválidos (campo ausente, tipo errado ou campo desconhecido)' })
  @ApiNotFoundResponse({ description: 'Caçamba não encontrada (CACAMBA_NAO_ENCONTRADA)' })
  @ApiConflictResponse({
    description:
      'A caçamba não está bloqueada (CACAMBA_NAO_ESTA_BLOQUEADA) ou está bloqueada sem retorno ' +
      'registrado (CACAMBA_BLOQUEADA_SEM_RETORNO)',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'O pedido contraria uma regra: nada foi alterado (CORRECAO_SEM_ALTERACAO), divergência ainda acima ' +
      'da tolerância sem justificativa (JUSTIFICATIVA_OBRIGATORIA), data inválida',
  })
  correcaoNf(
    @Body() dto: CorrecaoNfDto,
    @CurrentUser() usuario: UsuarioAutenticado,
    @ChaveIdempotencia() chave?: string,
  ) {
    return this.service.registrarCorrecaoNf(dto, usuario.id, undefined, chave);
  }

  @Post('venda-coleta')
  @Perfis('ADMIN', 'CONTROLE', 'LOGISTICA')
  @ApiOperation({
    summary: 'Registra a venda e a coleta de uma caçamba pela compradora',
    description:
      'Informa o material e o peso bruto (depois de escorrer o óleo); o líquido é calculado (bruto − tara) e ' +
      'precisa ser maior que zero. Vale para caçamba cheia para venda, para a fixa em enchimento na baia e ' +
      'para a de giro vazia que encheu no pátio; a bloqueada por divergência só pode ser vendida depois de ' +
      'corrigida a NF da subcontratada. A caçamba vai para o local fora de operação e fica sem material; se o ' +
      'material tem nome de venda, a venda é registrada com esse nome. O número da NF da venda é opcional: ' +
      'sem ele, a venda fica como NF pendente. Os erros de regra trazem o campo `codigo` (ex.: ' +
      'CACAMBA_BLOQUEADA_PARA_VENDA).',
  })
  @ApiCreatedResponse({ type: VendaColetaResponseDto })
  @ApiBadRequestResponse({ description: 'Dados inválidos (campo ausente, tipo errado ou campo desconhecido)' })
  @ApiNotFoundResponse({ description: 'Caçamba não encontrada (CACAMBA_NAO_ENCONTRADA)' })
  @ApiConflictResponse({
    description:
      'A caçamba não pode ser vendida agora (CACAMBA_AINDA_NA_SUBCONTRATADA, CACAMBA_JA_COLETADA, ' +
      'CACAMBA_BLOQUEADA_PARA_VENDA)',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'O pedido contraria uma regra: caçamba somente-fixa vazia, material ou local inexistente/inativo/' +
      'inadequado, pesagem que não confirma a carga, local de destino obrigatório, data inválida',
  })
  vendaColeta(
    @Body() dto: VendaColetaDto,
    @CurrentUser() usuario: UsuarioAutenticado,
    @ChaveIdempotencia() chave?: string,
  ) {
    return this.service.registrarVendaColeta(dto, usuario.id, undefined, chave);
  }

  @Post('retorno-compradora')
  @Perfis('ADMIN', 'CONTROLE', 'LOGISTICA')
  @ApiOperation({
    summary: 'Registra a volta de uma caçamba coletada, vazia, da compradora',
    description:
      'Sem pesagem: a movimentação grava a tara cadastrada. Sem cacambaSubstituidaId, a caçamba volta vazia, sem ' +
      'material, para o local de vazias informado ou, sem local, para o único local de vazias ativo. Com ' +
      'cacambaSubstituidaId (troca de fixas), ela entra na baia no lugar dessa fixa em enchimento: assume o local e ' +
      'o material dela, e a fixa fica cheia para venda no mesmo local, à espera da pesagem e da venda/coleta. As ' +
      'duas movimentações (RETORNO_COMPRADORA e TROCA_FIXA) ficam ligadas pelo grupoTrocaId. A troca é só entre ' +
      'caçambas do mesmo tipo e do mesmo perfil. Caçamba somente-fixa sempre volta pela troca; sem substituída ' +
      'informada, o sistema escolhe a única fixa possível, se houver. Os erros de regra trazem o campo `codigo` ' +
      '(ex.: CACAMBA_NAO_ESTA_COLETADA).',
  })
  @ApiCreatedResponse({ type: RetornoCompradoraResponseDto })
  @ApiBadRequestResponse({
    description: 'Dados inválidos (campo ausente, tipo errado, campo desconhecido, substituída e local juntos)',
  })
  @ApiNotFoundResponse({ description: 'Caçamba não encontrada (CACAMBA_NAO_ENCONTRADA)' })
  @ApiConflictResponse({
    description:
      'A caçamba não está coletada (CACAMBA_NAO_ESTA_COLETADA), ou a substituída não é uma fixa em ' +
      'enchimento na baia (CACAMBA_SUBSTITUIDA_NAO_ESTA_NA_BAIA) ou não tem material (CACAMBA_SUBSTITUIDA_SEM_MATERIAL)',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'O pedido contraria uma regra: caçamba substituída ou local inexistente, substituída obrigatória para ' +
      'a somente-fixa, perfil ou tipo diferente da substituída, material da fixa inativo/de outro proprietário/só de ' +
      'roll-on, local inativo ou que não é de vazias, local de destino obrigatório, data inválida',
  })
  retornoCompradora(
    @Body() dto: RetornoCompradoraDto,
    @CurrentUser() usuario: UsuarioAutenticado,
    @ChaveIdempotencia() chave?: string,
  ) {
    return this.service.registrarRetornoCompradora(dto, usuario.id, undefined, chave);
  }

  @Post('interna')
  @Perfis('ADMIN', 'CONTROLE', 'LOGISTICA')
  @ApiOperation({
    summary: 'Transfere uma caçamba no pátio de um local para outro',
    description:
      'Vale apenas para caçambas que estão no pátio (não em subcontratada nem coletadas). O local de destino ' +
      'deve estar ativo, ser diferente do atual e ser compatível com a situação da caçamba (vazia → vazias/misto; ' +
      'cheia → cheias/misto; em enchimento → fixas/misto). Não altera peso, material nem bloqueio. ' +
      'Os erros de regra trazem o campo `codigo` (ex.: LOCAL_INADEQUADO).',
  })
  @ApiCreatedResponse({ type: MovimentacaoInternaResponseDto })
  @ApiBadRequestResponse({ description: 'Dados inválidos (campo ausente, tipo errado ou campo desconhecido)' })
  @ApiNotFoundResponse({ description: 'Caçamba não encontrada (CACAMBA_NAO_ENCONTRADA)' })
  @ApiConflictResponse({
    description: 'A caçamba não está no pátio (CACAMBA_NA_SUBCONTRATADA, CACAMBA_COLETADA, CACAMBA_SEM_LOCAL)',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'O pedido contraria uma regra: local inexistente, inativo, igual ao atual, incompatível com a situação ' +
      'da caçamba ou data inválida',
  })
  interna(
    @Body() dto: MovimentacaoInternaDto,
    @CurrentUser() usuario: UsuarioAutenticado,
    @ChaveIdempotencia() chave?: string,
  ) {
    return this.service.registrarMovimentacaoInterna(dto, usuario.id, undefined, chave);
  }

  @Patch(':id/nf-venda')
  @Perfis('ADMIN', 'CONTROLE', 'LOGISTICA')
  @ApiOperation({
    summary: 'Preenche o número da NF da venda em uma VENDA_COLETA criada com NF pendente',
    description:
      'Aceita apenas movimentações do tipo VENDA_COLETA com numeroNf nulo. Registra quem preencheu e quando, ' +
      'sem alterar peso, material, compradora nem o estado atual da caçamba. ' +
      'Os erros trazem o campo `codigo` (ex.: NF_VENDA_JA_PREENCHIDA).',
  })
  @ApiOkResponse({ type: PreencherNfVendaResponseDto })
  @ApiBadRequestResponse({ description: 'UUID inválido, numeroNf ausente/inválido ou campo desconhecido' })
  @ApiNotFoundResponse({ description: 'Movimentação não encontrada (MOVIMENTACAO_NAO_ENCONTRADA)' })
  @ApiConflictResponse({
    description:
      'A movimentação não é uma venda/coleta (MOVIMENTACAO_NAO_E_VENDA) ou já tem NF preenchida ' +
      '(NF_VENDA_JA_PREENCHIDA)',
  })
  preencherNfVenda(
    @Param() { id }: MovimentacaoIdParamDto,
    @Body() dto: PreencherNfVendaDto,
    @CurrentUser() usuario: UsuarioAutenticado,
  ) {
    return this.service.preencherNfVenda(id, dto, usuario.id);
  }

  @Patch(':id/nf-venda/correcao')
  @Perfis('ADMIN', 'CONTROLE')
  @ApiOperation({
    summary: 'Corrige o número da NF já informado em uma VENDA_COLETA',
    description:
      'Vale também depois que a caçamba voltou. Muda só o número, quem o informou e quando; o número anterior e a ' +
      'justificativa ficam na auditoria. Os erros trazem o campo `codigo` (ex.: NF_VENDA_PENDENTE).',
  })
  @ApiOkResponse({ type: PreencherNfVendaResponseDto })
  @ApiBadRequestResponse({ description: 'UUID, numeroNf ou justificativa inválidos, ou campo desconhecido' })
  @ApiNotFoundResponse({ description: 'Movimentação não encontrada (MOVIMENTACAO_NAO_ENCONTRADA)' })
  @ApiConflictResponse({
    description:
      'A movimentação não é uma venda/coleta (MOVIMENTACAO_NAO_E_VENDA), foi estornada ' +
      '(MOVIMENTACAO_JA_ESTORNADA) ou ainda não tem NF (NF_VENDA_PENDENTE)',
  })
  @ApiUnprocessableEntityResponse({ description: 'O número é igual ao atual (CORRECAO_SEM_ALTERACAO)' })
  corrigirNfVenda(
    @Param() { id }: MovimentacaoIdParamDto,
    @Body() dto: CorrigirNfVendaDto,
    @CurrentUser() usuario: UsuarioAutenticado,
  ) {
    return this.service.corrigirNfVenda(id, dto, usuario.id);
  }

  @Post(':id/estorno')
  @Perfis('ADMIN', 'CONTROLE')
  @ApiOperation({
    summary: 'Estorna a última movimentação não estornada de uma caçamba (ou par de troca de fixas)',
    description:
      'Perfis ADMIN e CONTROLE. Nunca apaga o registro original: grava uma movimentação ESTORNO vinculada ' +
      'via estornaMovimentacaoId, restaura o estado anterior da caçamba e incrementa versaoBackend. ' +
      'Se a movimentação pertencer a um grupoTrocaId (troca de fixas), estorna o par atomicamente com lock ' +
      'ordenado por caçamba. Justificativa obrigatória.',
  })
  @ApiCreatedResponse({ type: EstornoResponseDto })
  @ApiBadRequestResponse({ description: 'UUID inválido, justificativa ausente/curta ou campo desconhecido' })
  @ApiNotFoundResponse({ description: 'Movimentação não encontrada (MOVIMENTACAO_NAO_ENCONTRADA)' })
  @ApiConflictResponse({
    description:
      'O local ou a unidade de volta está inativo ou mudou de função (ESTORNO_DESTINO_INDISPONIVEL), ' +
      'a movimentação já foi estornada (MOVIMENTACAO_JA_ESTORNADA), é um estorno (MOVIMENTACAO_E_ESTORNO) ou ' +
      'não é a última movimentação válida da caçamba (APENAS_ULTIMA_MOVIMENTACAO_PODE_SER_ESTORNADA)',
  })
  estornar(
    @Param() { id }: MovimentacaoIdParamDto,
    @Body() dto: EstornoDto,
    @CurrentUser() usuario: UsuarioAutenticado,
    @ChaveIdempotencia() chave?: string,
  ) {
    return this.service.estornarMovimentacao(id, dto, usuario.id, undefined, chave);
  }

  @Get('retorno-compradora/fixas-substituiveis')
  @ApiOperation({
    summary: 'Fixas em enchimento na baia que a caçamba coletada pode substituir na troca de fixas',
    description:
      'Mesmo tipo e mesmo perfil da caçamba, e material que ela pode levar: a mesma conferência do retorno da ' +
      'compradora, então toda fixa da lista é aceita na troca.',
  })
  @ApiOkResponse({ type: CacambaResponseDto, isArray: true })
  @ApiBadRequestResponse({ description: 'cacambaId ausente ou inválido' })
  @ApiNotFoundResponse({ description: 'Caçamba não encontrada (CACAMBA_NAO_ENCONTRADA)' })
  @ApiConflictResponse({ description: 'A caçamba não está coletada (CACAMBA_NAO_ESTA_COLETADA)' })
  fixasSubstituiveis(@Query() { cacambaId }: FixasSubstituiveisQuery) {
    return this.service.listarFixasSubstituiveis(cacambaId);
  }
}

import { ApiProperty } from '@nestjs/swagger';
import { tipoOperacaoEnum } from '../../../db/schema';
import { CacambaResponseDto } from '../../cacambas/dto/cacamba-response.dto';

class ItemResumoDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Pátio Vazias' })
  nome: string;
}

class CacambaResumoDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'RE48' })
  numero: string;
}

export class MovimentacaoResponseDto {
  @ApiProperty({ example: '0b8f2c1e-6f0b-4c53-9c3e-2f8d9b7a1e55' })
  id: string;

  @ApiProperty({ enum: tipoOperacaoEnum.enumValues, example: 'SAIDA_VAZIA' })
  tipoOperacao: string;

  @ApiProperty({ example: '2026-11-02T11:30:00.000Z', description: 'Quando a operação aconteceu' })
  dataHora: Date;

  @ApiProperty({ example: '2026-11-02T11:42:10.000Z', description: 'Quando ela foi lançada no sistema' })
  criadoEm: Date;

  @ApiProperty({ type: CacambaResumoDto })
  cacamba: CacambaResumoDto;

  @ApiProperty({ type: ItemResumoDto, nullable: true })
  localOrigem: ItemResumoDto | null;

  @ApiProperty({ type: ItemResumoDto, nullable: true })
  localDestino: ItemResumoDto | null;

  @ApiProperty({ type: ItemResumoDto, nullable: true })
  subcontratada: ItemResumoDto | null;

  @ApiProperty({ type: ItemResumoDto, nullable: true })
  material: ItemResumoDto | null;

  @ApiProperty({ type: ItemResumoDto, description: 'Quem lançou' })
  usuario: ItemResumoDto;

  @ApiProperty({ example: 'José da Silva', nullable: true })
  motorista: string | null;

  @ApiProperty({ example: '2430.00', description: 'Tara (kg) usada nesta viagem, como texto para não perder precisão' })
  taraKg: string;

  @ApiProperty({ example: null, nullable: true })
  pesoBrutoKg: string | null;

  @ApiProperty({ example: null, nullable: true })
  pesoLiquidoKg: string | null;

  @ApiProperty({ example: null, nullable: true })
  numeroNf: string | null;

  @ApiProperty({ type: ItemResumoDto, nullable: true, description: 'Quem preencheu a NF da venda pendente' })
  nfPreenchidaPor: ItemResumoDto | null;

  @ApiProperty({
    example: null,
    nullable: true,
    description: 'Quando a NF da venda pendente foi preenchida',
  })
  nfPreenchidaEm: Date | null;

  @ApiProperty({ example: null, nullable: true })
  pesoNfKg: string | null;

  @ApiProperty({ example: null, nullable: true })
  divergenciaPercentual: string | null;

  @ApiProperty({ example: null, nullable: true })
  justificativa: string | null;

  @ApiProperty({ example: null, nullable: true })
  grupoTrocaId: string | null;

  @ApiProperty({
    example: null,
    nullable: true,
    description: 'UUID da movimentação original estornada (preenchido apenas em registros do tipo ESTORNO)',
  })
  estornaMovimentacaoId: string | null;

  @ApiProperty({ example: false, description: 'true quando este lançamento já foi desfeito por um ESTORNO' })
  estornada: boolean;

  @ApiProperty({ example: null, nullable: true })
  observacao: string | null;
}

export class SaidaVaziaResponseDto {
  @ApiProperty({ type: MovimentacaoResponseDto })
  movimentacao: MovimentacaoResponseDto;

  @ApiProperty({ type: CacambaResponseDto, description: 'Como a caçamba ficou depois da saída' })
  cacamba: CacambaResponseDto;
}

export class MovimentacaoInternaResponseDto {
  @ApiProperty({ type: MovimentacaoResponseDto })
  movimentacao: MovimentacaoResponseDto;

  @ApiProperty({ type: CacambaResponseDto, description: 'Como a caçamba ficou depois da movimentação interna' })
  cacamba: CacambaResponseDto;
}

class AvisoDto {
  @ApiProperty({ example: 'MATERIAL_DIFERENTE_DA_SAIDA' })
  codigo: string;

  @ApiProperty({ example: 'A caçamba saiu com Material 1 e voltou com Material 1 Contaminado.' })
  mensagem: string;
}

export class RetornoCheiaResponseDto {
  @ApiProperty({ type: MovimentacaoResponseDto })
  movimentacao: MovimentacaoResponseDto;

  @ApiProperty({ type: CacambaResponseDto, description: 'Como a caçamba ficou depois do retorno (veja `bloqueada`)' })
  cacamba: CacambaResponseDto;

  @ApiProperty({
    type: AvisoDto,
    isArray: true,
    description: 'O retorno foi aceito, mas a tela deve mostrar: material diferente do da saída, caçamba bloqueada',
  })
  avisos: AvisoDto[];
}

export class CorrecaoNfResponseDto {
  @ApiProperty({
    type: MovimentacaoResponseDto,
    description: 'O lançamento da correção: traz a NF e a divergência depois da correção, sem pesagem nova',
  })
  movimentacao: MovimentacaoResponseDto;

  @ApiProperty({ type: CacambaResponseDto, description: 'Como a caçamba ficou depois da correção (veja `bloqueada`)' })
  cacamba: CacambaResponseDto;

  @ApiProperty({
    type: AvisoDto,
    isArray: true,
    description: 'Sempre um aviso com o desfecho: CACAMBA_LIBERADA ou CACAMBA_CONTINUA_BLOQUEADA',
  })
  avisos: AvisoDto[];
}

export class VendaColetaResponseDto {
  @ApiProperty({
    type: MovimentacaoResponseDto,
    description: 'O lançamento da venda: traz o material registrado (com o nome de venda, se houver) e a pesagem',
  })
  movimentacao: MovimentacaoResponseDto;

  @ApiProperty({
    type: CacambaResponseDto,
    description: 'Como a caçamba ficou depois da coleta: coletada, fora de operação, sem material',
  })
  cacamba: CacambaResponseDto;

  @ApiProperty({
    type: AvisoDto,
    isArray: true,
    description:
      'A venda foi aceita, mas a tela deve mostrar: material diferente do da caçamba, material registrado ' +
      'com o nome de venda, NF pendente',
  })
  avisos: AvisoDto[];
}

class TrocaDaFixaDto {
  @ApiProperty({
    type: MovimentacaoResponseDto,
    description: 'O lançamento TROCA_FIXA da fixa substituída, com o mesmo grupoTrocaId do retorno',
  })
  movimentacao: MovimentacaoResponseDto;

  @ApiProperty({
    type: CacambaResponseDto,
    description: 'Como a fixa substituída ficou: cheia para venda, no mesmo local, com o mesmo material',
  })
  cacamba: CacambaResponseDto;
}

export class PreencherNfVendaResponseDto {
  @ApiProperty({
    type: MovimentacaoResponseDto,
    description: 'A venda atualizada com o número da NF, quem preencheu e quando',
  })
  movimentacao: MovimentacaoResponseDto;
}

export class EstornoResponseDto {
  @ApiProperty({
    type: MovimentacaoResponseDto,
    description: 'O registro ESTORNO gravado na trilha de auditoria (a movimentação original permanece intacta)',
  })
  movimentacao: MovimentacaoResponseDto;

  @ApiProperty({ type: CacambaResponseDto, description: 'A caçamba restaurada ao estado anterior' })
  cacamba: CacambaResponseDto;

  @ApiProperty({
    type: TrocaDaFixaDto,
    nullable: true,
    description: 'Preenchido apenas quando a movimentação estornada fazia parte de uma troca de fixas pareada',
  })
  parEstornado: TrocaDaFixaDto | null;
}

export class RetornoCompradoraResponseDto {
  @ApiProperty({
    type: MovimentacaoResponseDto,
    description:
      'O lançamento do retorno: sem pesagem, com a tara cadastrada; na troca de fixas, com o material da fixa',
  })
  movimentacao: MovimentacaoResponseDto;

  @ApiProperty({
    type: CacambaResponseDto,
    description: 'Como a caçamba ficou: vazia no local de vazias ou, na troca, em enchimento na baia',
  })
  cacamba: CacambaResponseDto;

  @ApiProperty({
    type: AvisoDto,
    isArray: true,
    description:
      'Na troca de fixas: a fixa substituída ficou cheia para venda e, se foi o caso, que o sistema a escolheu',
  })
  avisos: AvisoDto[];

  @ApiProperty({
    type: TrocaDaFixaDto,
    nullable: true,
    description: 'Só na troca de fixas; nulo na volta para as vazias',
  })
  substituida: TrocaDaFixaDto | null;
}

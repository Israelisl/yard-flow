import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  registerDecorator,
  type ValidationArguments,
} from 'class-validator';
import { IdObrigatorio } from '../../../common/decorators/id-obrigatorio.decorator';
import { IdOpcionalNoCorpo } from '../../../common/decorators/id-opcional-no-corpo.decorator';
import { aparar, TEM_FUSO } from '../../../common/dto/entrada';

function NaoJuntoCom(outro: string) {
  return (alvo: object, propriedade: string) =>
    registerDecorator({
      name: 'naoJuntoCom',
      target: alvo.constructor,
      propertyName: propriedade,
      constraints: [outro],
      options: {
        message: `informe ${propriedade} (troca de fixas) ou ${outro} (volta para as vazias), não os dois`,
      },
      validator: {
        validate: (valor: unknown, args: ValidationArguments) =>
          valor == null || (args.object as Record<string, unknown>)[outro] == null,
      },
    });
}

export class RetornoCompradoraDto {
  @IdObrigatorio('Id da caçamba que voltou vazia da compradora')
  cacambaId: number;

  @IdOpcionalNoCorpo(
    'Troca de fixas: id da fixa em enchimento na baia que a caçamba substitui. Ela assume o local e o ' +
      'material dessa fixa, que fica cheia para venda. Caçamba somente-fixa sempre entra assim; se não for ' +
      'informado e houver uma única fixa que ela possa substituir, o sistema a escolhe',
  )
  @NaoJuntoCom('localDestinoId')
  cacambaSubstituidaId?: number;

  @IdOpcionalNoCorpo(
    'Local de vazias para onde a caçamba vai, quando não é troca de fixas. Se não for informado, vai para o ' +
      'único local de vazias ativo; havendo nenhum ou mais de um, é obrigatório',
  )
  localDestinoId?: number;

  @ApiPropertyOptional({ example: 'José da Silva', maxLength: 100, description: 'Motorista que trouxe a caçamba' })
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(100, { message: 'motorista deve ter no máximo 100 caracteres' })
  motorista?: string;

  @ApiPropertyOptional({
    example: '2026-11-05T08:30:00-03:00',
    description: 'Quando a caçamba chegou, com fuso (Z ou -03:00). Se não for informado, vale o momento do lançamento',
  })
  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true }, { message: 'dataHora deve estar no formato ISO 8601' })
  @Matches(TEM_FUSO, { message: 'dataHora deve incluir o fuso horário (ex.: Z ou -03:00)' })
  dataHora?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(1000, { message: 'observacao deve ter no máximo 1000 caracteres' })
  observacao?: string;
}

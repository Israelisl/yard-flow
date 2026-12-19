import { IdOpcional } from '../../../common/decorators/id-opcional.decorator';

export class ResumoQuery {
  @IdOpcional('Mostra só as caçambas dessa transportadora proprietária')
  proprietarioId?: number;
}

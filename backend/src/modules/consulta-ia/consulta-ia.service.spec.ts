import { describe, expect, it } from 'vitest';
import type { TenantDbService } from '../../db/tenant-db.service';
import type { DashboardService } from '../dashboard/dashboard.service';
import { ConsultaIaService } from './consulta-ia.service';

const admin = { perfil: 'ADMIN' as const, tenantId: 'empresa-a' };
const numeros = (n: number) => Array.from({ length: n }, (_, i) => `C${i + 1}`);

/** Serviço sem banco: `total` é o que existe, `lidas` é quantas linhas a consulta trouxe. */
function chat(total: number, lidas: number) {
  const itens = numeros(lidas).map((cacamba) => ({ cacamba, dataPrevista: '2026-12-26' }));
  const fora = numeros(lidas).map((numero) => ({ totalSemCorte: total, numero, unidadeExterna: 'Unidade A' }));
  return new ConsultaIaService(
    { emTransacao: () => Promise.resolve(fora) } as unknown as TenantDbService,
    {
      coletasProgramadas: () => Promise.resolve({ total, itens }),
      coletadasSemNfVenda: () => Promise.resolve({ total, itens }),
    } as unknown as DashboardService,
  );
}

describe('listas nas respostas do chat', () => {
  it.each([
    [
      'Quais coletas estão programadas?',
      (n: number) => `Há ${n} coleta(s) programada(s): `,
      (c: string) => `${c} (2026-12-26)`,
    ],
    [
      'Quais caçambas coletadas estão sem NF de venda?',
      (n: number) => `Há ${n} caçamba(s) coletada(s) sem NF de venda: `,
      (c: string) => c,
    ],
    [
      'Quais caçambas estão há mais tempo fora?',
      (n: number) => `Há ${n} caçamba(s) fora do pátio, da mais antiga para a mais recente: `,
      (c: string) => `${c} (Unidade A)`,
    ],
  ])('%s', async (pergunta, inicio, item) => {
    const cortada = await chat(25, 20).responder(pergunta, admin);
    expect(cortada.resposta).toBe(`${inicio(25)}${numeros(10).map(item).join(', ')} e mais 15.`);

    const inteira = await chat(10, 10).responder(pergunta, admin);
    expect(inteira.resposta).toBe(`${inicio(10)}${numeros(10).map(item).join(', ')}.`);
  });
});

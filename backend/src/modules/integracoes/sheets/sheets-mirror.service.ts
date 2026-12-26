import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { obterTenantAtual } from '../../../db/tenant-db.service';
import { validarUrlAppsScript } from './sheets-url';

export const SHEETS_MIRROR_OPCOES = Symbol('SHEETS_MIRROR_OPCOES');

export interface EventoMovimentacaoSheets {
  id: string;
  /** NF preenchida ou corrigida depois da venda: é outro aviso sobre a mesma movimentação, não uma repetição. */
  nfPreenchidaEm?: Date | string | null;
  tipoOperacao: string;
  dataHora: Date | string;
  cacamba: { id: number; numero: string };
  localOrigem?: { id: number; nome: string } | null;
  localDestino?: { id: number; nome: string } | null;
  subcontratada?: { id: number; nome: string } | null;
  material?: { id: number; nome: string } | null;
  pesoLiquidoKg?: string | null;
  numeroNf?: string | null;
}

export interface OpcoesSheetsMirror {
  timeoutMs?: number;
  maxTentativas?: number;
  backoffBaseMs?: number;
  limiteFalhasCircuito?: number;
  cooldownCircuitoMs?: number;
  fetchImpl?: typeof fetch;
}

@Injectable()
export class SheetsMirrorService {
  private readonly logger = new Logger(SheetsMirrorService.name);
  private readonly enviados = new Set<string>();
  private falhasConsecutivas = 0;
  private circuitoAbertoAte = 0;

  private readonly timeoutMs: number;
  private readonly maxTentativas: number;
  private readonly backoffBaseMs: number;
  private readonly limiteFalhasCircuito: number;
  private readonly cooldownCircuitoMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(
    private readonly config: ConfigService,
    @Optional() @Inject(SHEETS_MIRROR_OPCOES) opcoes: OpcoesSheetsMirror = {},
  ) {
    this.timeoutMs = opcoes.timeoutMs ?? 5_000;
    this.maxTentativas = opcoes.maxTentativas ?? 3;
    this.backoffBaseMs = opcoes.backoffBaseMs ?? 200;
    this.limiteFalhasCircuito = opcoes.limiteFalhasCircuito ?? 5;
    this.cooldownCircuitoMs = opcoes.cooldownCircuitoMs ?? 60_000;
    this.fetchImpl = opcoes.fetchImpl ?? fetch;
  }

  /** Dispara o espelho em background sem bloquear nem falhar a operação principal. */
  espelharAsync(evento: EventoMovimentacaoSheets): void {
    void this.espelhar(evento).catch((erro: unknown) => {
      const msg = erro instanceof Error ? erro.message : 'erro desconhecido';
      this.logger.warn(`Falha ao espelhar movimentação ${evento.id} no Google Sheets: ${msg}`);
    });
  }

  async espelhar(
    evento: EventoMovimentacaoSheets,
    agora = Date.now(),
  ): Promise<'IGNORADO' | 'DUPLICADO' | 'CIRCUITO_ABERTO' | 'ENVIADO' | 'FALHOU'> {
    const urlBruta = this.config.get<string>('GOOGLE_APPS_SCRIPT_URL')?.trim();
    const token = this.config.get<string>('GOOGLE_WEBHOOK_TOKEN')?.trim();
    if (!urlBruta || !token) return 'IGNORADO';
    // a planilha da env é de uma empresa só: evento de outra nunca pode ir para ela
    if (obterTenantAtual() !== this.config.get<string>('GOOGLE_ESPELHO_EMPRESA_ID')) return 'IGNORADO';

    const chave = evento.nfPreenchidaEm ? `${evento.id}:nf:${new Date(evento.nfPreenchidaEm).getTime()}` : evento.id;
    if (this.enviados.has(chave)) return 'DUPLICADO';
    if (agora < this.circuitoAbertoAte) return 'CIRCUITO_ABERTO';

    const urlValidada = validarUrlAppsScript(urlBruta);

    for (let tentativa = 1; tentativa <= this.maxTentativas; tentativa++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const resposta = await this.fetchImpl(urlValidada.toString(), {
          method: 'POST',
          redirect: 'manual', // evita redirecionamento SSRF para IPs privados
          headers: {
            'content-type': 'application/json',
            'x-webhook-token': token,
            'idempotency-key': chave,
          },
          body: JSON.stringify({
            idempotencyKey: chave,
            movimentacaoId: evento.id,
            tipoOperacao: evento.tipoOperacao,
            dataHora: evento.dataHora instanceof Date ? evento.dataHora.toISOString() : evento.dataHora,
            cacambaNumero: evento.cacamba.numero,
            localOrigem: evento.localOrigem?.nome ?? null,
            localDestino: evento.localDestino?.nome ?? null,
            subcontratada: evento.subcontratada?.nome ?? null,
            material: evento.material?.nome ?? null,
            pesoLiquidoKg: evento.pesoLiquidoKg ?? null,
            numeroNf: evento.numeroNf ?? null,
          }),
          signal: controller.signal,
        });
        clearTimeout(timer);

        // Apps Script pode responder 200 ou 302 para script.googleusercontent.com após processar o POST
        const redirectSeguro =
          resposta.status === 302 &&
          (resposta.headers.get('location') ?? '').startsWith('https://script.googleusercontent.com/');

        if (resposta.ok || redirectSeguro) {
          this.falhasConsecutivas = 0;
          this.registrarEnviado(chave);
          return 'ENVIADO';
        }
      } catch {
        clearTimeout(timer);
      }

      if (tentativa < this.maxTentativas && this.backoffBaseMs > 0) {
        await new Promise((r) => setTimeout(r, this.backoffBaseMs * 2 ** (tentativa - 1)));
      }
    }

    this.falhasConsecutivas += 1;
    if (this.falhasConsecutivas >= this.limiteFalhasCircuito) {
      this.circuitoAbertoAte = agora + this.cooldownCircuitoMs;
      this.logger.warn('Circuit breaker do Google Sheets aberto temporariamente após falhas consecutivas.');
    }
    return 'FALHOU';
  }

  private registrarEnviado(id: string) {
    if (this.enviados.size >= 5_000) {
      const primeiro = this.enviados.values().next().value;
      if (primeiro) this.enviados.delete(primeiro);
    }
    this.enviados.add(id);
  }
}

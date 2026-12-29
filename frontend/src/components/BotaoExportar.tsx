'use client';

import { useState } from 'react';
import { extrairMensagemErro } from '@/lib/api-navegador';

/** Baixa a planilha sem sair da tela: com um link comum, o erro da API abriria como JSON no navegador. */
export function BotaoExportar({ arquivo, query }: { arquivo: string; query: string }) {
  const [baixando, setBaixando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function exportar() {
    setErro(null);
    setBaixando(true);
    try {
      const res = await fetch(`/api/proxy/relatorios/${arquivo}${query}`, { cache: 'no-store' });
      if (res.status === 401) {
        const destino = encodeURIComponent(window.location.pathname + window.location.search);
        window.location.replace(`/login?retorno=${destino}&motivo=expirada`);
        return;
      }
      if (!res.ok) {
        setErro(
          res.status === 429
            ? 'Muitas exportações seguidas. Aguarde 1 minuto e tente de novo.'
            : extrairMensagemErro(await res.json().catch(() => null), 'Não foi possível exportar o relatório.'),
        );
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = arquivo;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setErro('Sem conexão com o servidor. Verifique sua rede e tente novamente.');
    } finally {
      setBaixando(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <button type="button" className="btn-secondary" disabled={baixando} onClick={() => void exportar()}>
        {baixando ? 'Exportando...' : 'Exportar Excel (.xlsx)'}
      </button>
      {erro ? (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 0, maxWidth: '420px' }}>
          {erro}
        </div>
      ) : null}
    </div>
  );
}

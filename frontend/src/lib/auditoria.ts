const ROTULOS_ACAO: Record<string, string> = {
  ADMIN_INICIAL_CRIADO: 'Administrador inicial criado',
  ADMIN_REDEFINIDO_DONO: 'Administrador redefinido pelo suporte',
  AUDITOR_MOTORISTA_REAL_ALTERADO: 'Visibilidade do motorista para o auditor alterada',
  CACAMBA_ATUALIZADA: 'Caçamba atualizada',
  CACAMBA_CRIADA: 'Caçamba criada',
  CACAMBA_EXCLUIDA: 'Caçamba excluída',
  COFRE_RECIFRADO: 'Chave de cifra dos segredos trocada',
  COMPARACAO_PESO_ALTERADA: 'Comparação de peso alterada',
  COMPRADORA_ATUALIZADA: 'Compradora atualizada',
  COMPRADORA_CRIADA: 'Compradora criada',
  COMPRADORA_EXCLUIDA: 'Compradora excluída',
  CONFIGURACAO_ATUALIZADA: 'Configurações atualizadas',
  CORRECAO_NF: 'Correção de NF',
  EMPRESA_CRIADA: 'Empresa criada',
  EMPRESA_REATIVADA: 'Empresa reativada',
  EMPRESA_SUSPENSA: 'Empresa suspensa',
  ESPELHO_PAUSADO_SUSPENSAO: 'Espelho em planilha pausado',
  ESTORNO: 'Lançamento estornado',
  FEEDBACK_ENVIADO: 'Feedback enviado',
  INTEGRACAO_ESPELHO_CONFIGURADA: 'Espelho em planilha configurado',
  LOCAL_ATUALIZADO: 'Local atualizado',
  LOCAL_CRIADO: 'Local criado',
  LOCAL_EXCLUIDO: 'Local excluído',
  MATERIAL_ATUALIZADO: 'Material atualizado',
  MATERIAL_CRIADO: 'Material criado',
  MATERIAL_EXCLUIDO: 'Material excluído',
  MFA_ATIVADO: 'Autenticador ativado',
  MFA_RECONFIGURACAO_INICIADA: 'Troca de autenticador iniciada',
  MFA_RECONFIGURADO: 'Autenticador trocado',
  MFA_RECUPERACAO_USADA: 'Código de recuperação usado',
  MFA_RESETADO: 'Autenticador resetado',
  MFA_VERIFICADO: 'Código do autenticador conferido',
  MOVIMENTACAO_INTERNA: 'Movimentação interna',
  NF_VENDA_CORRIGIDA: 'NF de venda corrigida',
  NF_VENDA_PREENCHIDA: 'NF de venda preenchida',
  PROGRAMACAO_CANCELADA: 'Programação cancelada',
  PROGRAMACAO_CRIADA: 'Programação criada',
  REAUTENTICACAO_CONFIRMADA: 'Senha confirmada para ação sensível',
  RELATORIO_EXPORTADO: 'Relatório exportado',
  RESET_SENHA_SOLICITADO: 'Pedido de senha nova',
  RETORNO_CHEIA: 'Retorno cheia',
  RETORNO_COMPRADORA: 'Retorno compradora',
  SAIDA_VAZIA: 'Saída vazia',
  SENHA_ALTERADA: 'Senha alterada',
  SENHA_RESETADA: 'Senha resetada',
  SENHA_VAZADA_VERIFICACAO_INDISPONIVEL: 'Verificação de senha vazada indisponível',
  SESSAO_CRIADA: 'Entrada no sistema',
  SESSAO_REVOGADA: 'Saída do sistema',
  SUPORTE_CHAMADO_ABERTO: 'Chamado de suporte aberto',
  SUPORTE_PRIORIDADE_RECLASSIFICADA: 'Prioridade do chamado alterada',
  TRANSPORTADORA_ATUALIZADA: 'Transportadora atualizada',
  TRANSPORTADORA_CRIADA: 'Transportadora criada',
  TRANSPORTADORA_EXCLUIDA: 'Transportadora excluída',
  TROCA_FIXA: 'Troca de fixa',
  UNIDADE_EXTERNA_ATUALIZADA: 'Unidade externa atualizada',
  UNIDADE_EXTERNA_CRIADA: 'Unidade externa criada',
  UNIDADE_EXTERNA_EXCLUIDA: 'Unidade externa excluída',
  USUARIO_ATUALIZADO: 'Usuário atualizado',
  USUARIO_CRIADO: 'Usuário criado',
  USUARIO_EXCLUIDO: 'Usuário excluído',
  VENDA_COLETA: 'Venda / coleta',
};

const ROTULOS_ALVO: Record<string, string> = {
  cacambas: 'Caçamba',
  compradoras: 'Compradora',
  configuracoes_empresa: 'Configurações',
  empresas: 'Empresa',
  fila_espelho_planilha: 'Espelho em planilha',
  integracoes_espelho: 'Espelho em planilha',
  locais: 'Local',
  materiais: 'Material',
  movimentacoes: 'Movimentação',
  programacoes_coleta: 'Programação',
  relatorios: 'Relatório',
  sessao: 'Sessão',
  subcontratadas: 'Unidade externa',
  suporte_registros: 'Suporte',
  transportadoras: 'Transportadora',
  usuario: 'Usuário',
  usuarios: 'Usuário',
};

export const ACOES_AUDITORIA = Object.entries(ROTULOS_ACAO).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));

export const rotuloAcao = (acao: string) => ROTULOS_ACAO[acao] ?? acao;
export const rotuloAlvo = (tipo: string) => ROTULOS_ALVO[tipo] ?? tipo;

const texto = (valor: unknown) => {
  if (valor === null || valor === undefined) return '-';
  if (typeof valor === 'boolean') return valor ? 'sim' : 'não';
  return typeof valor === 'object' ? JSON.stringify(valor) : String(valor);
};

/** Uma linha por campo gravado: "antes → depois" quando mudou, só o valor quando não há com o que comparar. */
export function detalhesDaMudanca(
  anterior: Record<string, unknown> | null,
  novo: Record<string, unknown> | null,
): Array<{ campo: string; valor: string }> {
  const campos = [...new Set([...Object.keys(anterior ?? {}), ...Object.keys(novo ?? {})])];
  return campos.map((campo) => {
    const temAntes = anterior !== null && campo in anterior;
    const temDepois = novo !== null && campo in novo;
    const antes = texto(anterior?.[campo]);
    const depois = texto(novo?.[campo]);
    return {
      campo,
      valor: temAntes && temDepois && antes !== depois ? `${antes} → ${depois}` : temDepois ? depois : antes,
    };
  });
}

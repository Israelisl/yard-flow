export interface ItemArmazenamentoNavegador {
  tipo: 'cookie' | 'localStorage';
  chave: string;
  finalidade: string;
  retencao: string;
  essencial: boolean;
}

export const REGISTRO_COOKIES_E_STORAGE: readonly ItemArmazenamentoNavegador[] = [
  {
    tipo: 'cookie',
    chave: '__Host-yard_flow_session',
    finalidade: 'Manter a sessão autenticada do usuário no ambiente publicado.',
    retencao: 'Até o encerramento da sessão ou expiração por inatividade/prazo máximo.',
    essencial: true,
  },
  {
    tipo: 'cookie',
    chave: 'yard_flow_session',
    finalidade: 'Manter a sessão autenticada do usuário em ambiente local de desenvolvimento.',
    retencao: 'Até o encerramento da sessão ou expiração por inatividade/prazo máximo.',
    essencial: true,
  },
  {
    tipo: 'cookie',
    chave: '__Host-yard_flow_dispositivo',
    finalidade: 'Reconhecer um navegador já usado, para que tentativas de terceiros não bloqueiem o seu login.',
    retencao: '180 dias a partir do último login neste navegador.',
    essencial: true,
  },
  {
    tipo: 'cookie',
    chave: 'yard_flow_dispositivo',
    finalidade: 'Reconhecer um navegador já usado em ambiente local de desenvolvimento.',
    retencao: '180 dias a partir do último login neste navegador.',
    essencial: true,
  },
  {
    tipo: 'localStorage',
    chave: 'yard_flow_tema',
    finalidade: 'Lembrar a preferência de tema claro ou escuro escolhida na interface.',
    retencao: 'Enquanto permanecer salvo no navegador do usuário.',
    essencial: false,
  },
  {
    tipo: 'localStorage',
    chave: 'yard-flow-consulta-canto',
    finalidade: 'Lembrar o canto da tela escolhido para o botão flutuante de consulta operacional.',
    retencao: 'Enquanto permanecer salvo no navegador do usuário.',
    essencial: false,
  },
] as const;

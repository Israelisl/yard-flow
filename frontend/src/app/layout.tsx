import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { connection } from 'next/server';
import { AcoesFlutuantes } from '@/components/AcoesFlutuantes';
// a ordem é a da cascata: trocar muda o visual
import '../styles/tokens.css';
import '../styles/base.css';
import '../styles/inicio-topo.css';
import '../styles/formularios-e-tabelas.css';
import '../styles/telas-pequenas.css';
import '../styles/consulta-flutuante.css';
import '../styles/inicio-secoes.css';
import '../styles/menus-e-janelas.css';
import '../styles/painel.css';

const bigShoulders = localFont({
  src: './fonts/big-shoulders-variable.woff2',
  weight: '700 800',
  variable: '--font-display',
  display: 'swap',
});

const ibmPlexSans = localFont({
  src: './fonts/ibm-plex-sans-variable.woff2',
  weight: '400 700',
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = localFont({
  src: './fonts/jetbrains-mono-variable.woff2',
  weight: '400 700',
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'Yard Flow | Controle de Caçambas e Pátio Industrial', template: '%s | Yard Flow' },
  description:
    'Controle de movimentação de caçambas, pesagem, conferência de NF e estoque em unidades externas (clientes e obras).',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f4f2ec' },
    { media: '(prefers-color-scheme: dark)', color: '#0f1114' },
  ],
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // página estática não recebe o nonce da CSP e ficaria sem JavaScript
  await connection();
  return (
    <html
      lang="pt-BR"
      className={`${bigShoulders.variable} ${ibmPlexSans.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body>
        {children}
        <AcoesFlutuantes />
      </body>
    </html>
  );
}

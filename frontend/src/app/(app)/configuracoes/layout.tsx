// a página é 'use client' e não pode exportar metadata
export const metadata = { title: 'Configurações' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

// a página é 'use client' e não pode exportar metadata
export const metadata = { title: 'Caçambas' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

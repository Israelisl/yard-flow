import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { chamarApiServidor, NOME_COOKIE_SESSAO } from '@/lib/api-client';
import type { Usuario } from '@/lib/tipos';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const token = (await cookies()).get(NOME_COOKIE_SESSAO)?.value;
  if (!token) redirect('/login');

  const res = await chamarApiServidor<Usuario>('/auth/me', { token });
  if (!res.ok) redirect('/login');

  return <AppShell usuario={res.dados}>{children}</AppShell>;
}

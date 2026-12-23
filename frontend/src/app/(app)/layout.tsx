import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { SistemaIndisponivel } from '@/components/Estados';
import { chamarApiServidor, extrairIpCliente, nomeCookieSessao, sessaoRecusada } from '@/lib/api-client';
import type { Usuario } from '@/lib/tipos';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const token = (await cookies()).get(nomeCookieSessao())?.value;
  if (!token) redirect('/login');

  const res = await chamarApiServidor<Usuario>('/auth/me', { token, ipCliente: extrairIpCliente(await headers()) });
  if (!res.ok) {
    if (sessaoRecusada(res.status)) redirect('/login?motivo=expirada');
    return <SistemaIndisponivel />;
  }
  if (res.dados.trocaSenhaObrigatoria || res.dados.mfaPendente) {
    redirect('/primeiro-acesso');
  }

  return <AppShell usuario={res.dados}>{children}</AppShell>;
}

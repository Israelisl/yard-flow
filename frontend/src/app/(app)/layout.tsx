import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { SistemaIndisponivel } from '@/components/Estados';
import { chamarApiServidor, extrairIpCliente, nomeCookieSessao, sessaoRecusada } from '@/lib/api-client';
import type { RotulosPerfis, Usuario } from '@/lib/tipos';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const token = (await cookies()).get(nomeCookieSessao())?.value;
  if (!token) redirect('/login');

  const ipCliente = extrairIpCliente(await headers());
  const res = await chamarApiServidor<Usuario>('/auth/me', { token, ipCliente });
  if (!res.ok) {
    if (sessaoRecusada(res.status)) redirect('/login?motivo=expirada');
    return <SistemaIndisponivel />;
  }
  if (res.dados.trocaSenhaObrigatoria || res.dados.mfaPendente) {
    redirect('/primeiro-acesso');
  }

  // rótulo é cosmético: se falhar, a tela abre com o código do perfil
  const cfg = await chamarApiServidor<{ rotulosPerfis?: RotulosPerfis }>('/configuracoes', { token, ipCliente });
  const rotuloPerfil = cfg.ok ? cfg.dados.rotulosPerfis?.[res.dados.perfil] : undefined;

  return (
    <AppShell usuario={res.dados} rotuloPerfil={rotuloPerfil}>
      {children}
    </AppShell>
  );
}

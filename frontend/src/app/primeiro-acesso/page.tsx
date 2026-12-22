import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { SistemaIndisponivel } from '@/components/Estados';
import { PrimeiroAcessoFluxo } from '@/components/PrimeiroAcessoFluxo';
import { chamarApiServidor, extrairIpCliente, nomeCookieSessao, sessaoRecusada } from '@/lib/api-client';
import type { Usuario } from '@/lib/tipos';

export const metadata = { title: 'Primeiro acesso' };

export default async function PrimeiroAcessoPage() {
  const token = (await cookies()).get(nomeCookieSessao())?.value;
  if (!token) redirect('/login');

  const res = await chamarApiServidor<Usuario>('/auth/me', { token, ipCliente: extrairIpCliente(await headers()) });
  if (!res.ok) {
    if (sessaoRecusada(res.status)) redirect('/login?motivo=expirada');
    return <SistemaIndisponivel />;
  }

  if (!res.dados.trocaSenhaObrigatoria && !res.dados.mfaPendente) {
    redirect('/dashboard');
  }

  return <PrimeiroAcessoFluxo usuarioInicial={res.dados} />;
}

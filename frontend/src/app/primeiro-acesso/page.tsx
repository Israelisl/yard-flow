import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { PrimeiroAcessoFluxo } from '@/components/PrimeiroAcessoFluxo';
import { chamarApiServidor, nomeCookieSessao } from '@/lib/api-client';
import type { Usuario } from '@/lib/tipos';

export default async function PrimeiroAcessoPage() {
  const token = (await cookies()).get(nomeCookieSessao())?.value;
  if (!token) redirect('/login');

  const res = await chamarApiServidor<Usuario>('/auth/me', { token });
  if (!res.ok) redirect('/login');

  if (!res.dados.trocaSenhaObrigatoria && !res.dados.mfaPendente) {
    redirect('/dashboard');
  }

  return <PrimeiroAcessoFluxo usuarioInicial={res.dados} />;
}

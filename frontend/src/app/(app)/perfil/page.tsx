import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { EstadoErro } from '@/components/Estados';
import { MeuPerfil } from '@/components/MeuPerfil';
import { chamarApiServidor, nomeCookieSessao, sessaoRecusada } from '@/lib/api-client';
import type { Usuario } from '@/lib/tipos';

export const metadata = { title: 'Meu perfil' };

export default async function PerfilPage() {
  const token = (await cookies()).get(nomeCookieSessao())?.value;
  if (!token) redirect('/login');

  const res = await chamarApiServidor<Usuario>('/auth/me', { token });
  if (!res.ok) {
    if (sessaoRecusada(res.status)) redirect('/login?motivo=expirada');
    return <EstadoErro mensagem="Não foi possível carregar o seu perfil. Recarregue a página em instantes." />;
  }

  return <MeuPerfil usuario={res.dados} />;
}

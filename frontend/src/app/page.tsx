import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { NOME_COOKIE_SESSAO } from '@/lib/api-client';

export default async function HomePage() {
  const token = (await cookies()).get(NOME_COOKIE_SESSAO)?.value;
  redirect(token ? '/dashboard' : '/login');
}

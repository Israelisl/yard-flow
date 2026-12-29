import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';
import type { PerfilUsuario } from '../src/lib/tipos';

const BACKEND = resolve(__dirname, '../../backend');
export const SENHA = 'senha-definitiva-e2e';

export function criarUsuario(perfil: PerfilUsuario) {
  const email = `${perfil.toLowerCase()}-${randomUUID()}@demo.exemplo`;
  const saida = execFileSync(
    process.execPath,
    ['--import', 'tsx', 'src/db/criar-usuario.ts', '--nome', `Teste ${perfil}`, '--email', email, '--perfil', perfil],
    { cwd: BACKEND, encoding: 'utf8', env: { ...process.env, DATABASE_URL: process.env.E2E_DATABASE_URL } },
  );
  const senhaTemporaria = /Senha temporária[^\n]*\n\s*(\S+)/.exec(saida)?.[1];
  if (!senhaTemporaria) throw new Error('O script não mostrou a senha temporária.');
  return { email, senhaTemporaria };
}

export function codigoTotp(segredo: string, passo: number): string {
  const bits = [...segredo]
    .map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0'))
    .join('');
  const chave = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => Number.parseInt(b, 2)));
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(passo));
  const hmac = createHmac('sha1', chave).update(contador).digest();
  return String((hmac.readUInt32BE(hmac[19] & 0x0f) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

export const passoAtual = () => Math.floor(Date.now() / 30_000);

export async function entrar(page: Page, email: string, senha: string) {
  await page.goto('/login');
  await page.getByLabel('Código da empresa').fill('demo');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(senha);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

/** Primeiro acesso completo pela tela; devolve a chave do autenticador quando o perfil exige um. */
export async function entrarPelaPrimeiraVez(page: Page, perfil: PerfilUsuario) {
  const { email, senhaTemporaria } = criarUsuario(perfil);
  await entrar(page, email, senhaTemporaria);

  await expect(page.getByRole('heading', { name: 'Definir nova senha' })).toBeVisible();
  await page.locator('#senhaAtual').fill(senhaTemporaria);
  await page.locator('#novaSenha').fill(SENHA);
  await page.locator('#confirmacaoSenha').fill(SENHA);
  await page.getByRole('button', { name: 'Atualizar senha' }).click();

  let segredo = '';
  let passoUsado = 0;
  if (perfil === 'ADMIN') {
    await page.getByRole('button', { name: 'Gerar chave do autenticador' }).click();
    segredo = await page.locator('#chaveMfa').inputValue();
    passoUsado = passoAtual();
    await page.locator('#codigoConfirmar').fill(codigoTotp(segredo, passoUsado));
    await page.getByRole('button', { name: 'Ativar verificação em duas etapas' }).click();
    await page.locator('#codigosGuardados').check();
    await page.getByRole('button', { name: 'Ir para o painel' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Painel operacional' })).toBeVisible();
  return { email, segredo, passoUsado };
}

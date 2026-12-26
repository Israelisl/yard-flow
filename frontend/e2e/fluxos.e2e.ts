import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { PerfilUsuario } from '../src/lib/tipos';

const BACKEND = resolve(__dirname, '../../backend');
const SENHA = 'senha-definitiva-e2e';

function criarUsuario(perfil: PerfilUsuario) {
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

function codigoTotp(segredo: string, passo: number): string {
  const bits = [...segredo]
    .map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0'))
    .join('');
  const chave = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => Number.parseInt(b, 2)));
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(passo));
  const hmac = createHmac('sha1', chave).update(contador).digest();
  return String((hmac.readUInt32BE(hmac[19] & 0x0f) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

const passoAtual = () => Math.floor(Date.now() / 30_000);

async function entrar(page: Page, email: string, senha: string) {
  await page.goto('/login');
  await page.getByLabel('Código da empresa').fill('demo');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(senha);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

/** Primeiro acesso completo pela tela; devolve a chave do autenticador quando o perfil exige um. */
async function entrarPelaPrimeiraVez(page: Page, perfil: PerfilUsuario) {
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

/** Recusas da CSP em todas as páginas abertas pelo teste. */
async function vigiarCsp(page: Page) {
  const recusas: string[] = [];
  await page.exposeFunction('anotarRecusaCsp', (recusa: string) => recusas.push(recusa));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      const { anotarRecusaCsp } = window as unknown as { anotarRecusaCsp: (recusa: string) => void };
      anotarRecusaCsp(`${e.effectiveDirective} ${e.blockedURI}`);
    });
  });
  return recusas;
}

const linhaDoHistorico = (page: Page, operacao: string, cacamba: string) =>
  page
    .getByRole('row')
    .filter({ has: page.getByText(operacao, { exact: true }) })
    .filter({ has: page.getByRole('cell', { name: cacamba, exact: true }) });

test('login: senha temporária, senha nova e entrada direta no painel', async ({ page }) => {
  const { email } = await entrarPelaPrimeiraVez(page, 'CONTROLE');

  await page.context().clearCookies();
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login/);

  await entrar(page, email, 'senha-que-nao-existe');
  await expect(page.locator('.alert-danger')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);

  await entrar(page, email, SENHA);
  await expect(page.getByRole('heading', { name: 'Painel operacional' })).toBeVisible();
});

test('CSP: login e painel sem recusas, e script inline sem nonce bloqueado', async ({ page }) => {
  const recusas = await vigiarCsp(page);
  await entrarPelaPrimeiraVez(page, 'CONTROLE');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Painel operacional' })).toBeVisible();
  expect(recusas).toEqual([]);

  // como chegaria num XSS: dentro do HTML da página, sem o nonce do pedido
  await page.route('**/login', async (rota) => {
    const resposta = await rota.fetch();
    const injetado =
      "<script>document.title = 'injetado'</script><img src='data:,' onerror=\"document.title = 'injetado'\">";
    await rota.fulfill({ response: resposta, body: (await resposta.text()).replace('</body>', `${injetado}</body>`) });
  });
  await page.context().clearCookies();
  await page.goto('/login');
  await expect.poll(() => [...recusas].sort()).toEqual(['script-src-attr inline', 'script-src-elem inline']);
  await expect(page).not.toHaveTitle('injetado');
});

test('retorno cheia: 12.430 é doze mil quatrocentos e trinta quilos', async ({ page }) => {
  await entrarPelaPrimeiraVez(page, 'LOGISTICA');
  await page.goto('/movimentacoes');
  await page.getByRole('button', { name: 'Retorno cheia', exact: true }).click();
  const opcao = page.locator('#mov-cacamba option', { hasText: 'R003' });
  await page.locator('#mov-cacamba').selectOption(await opcao.getAttribute('value'));
  await page.locator('#mov-bruto').fill('12.430');
  await page.locator('#mov-nf').fill('NF-E2E-1');
  await page.locator('#mov-peso-nf').fill('9.980');
  await page.locator('#mov-local').selectOption({ label: 'Pátio Cheias' });
  await page.getByRole('button', { name: 'Registrar movimentação' }).click();

  await expect(page.locator('.alert-ok')).toContainText('registrada para a caçamba R003');
  // tara de 2.450 kg no seed: 12.430 - 2.450
  await expect(linhaDoHistorico(page, 'Retorno cheia', 'R003')).toContainText('9.980,00 kg');
});

test('comparação de peso: senha errada não muda nada nem derruba a sessão; a certa desliga', async ({ page }) => {
  const { segredo, passoUsado } = await entrarPelaPrimeiraVez(page, 'ADMIN');
  await page.goto('/configuracoes');
  const cartao = page.locator('form', { hasText: 'Comparação de peso e bloqueio por NF' });
  const desativar = cartao.getByRole('button', { name: 'Desativar comparação de peso' });
  // cada código vale uma vez; a API aceita o do passo seguinte
  const codigo = () => codigoTotp(segredo, Math.max(passoUsado + 1, passoAtual()));

  await test.step('senha errada na confirmação', async () => {
    await cartao.locator('#senhaReauth').fill('senha-errada-e2e');
    await cartao.locator('#totpReauth').fill(codigo());
    await cartao.locator('#motivoPeso').fill('Balança em manutenção');
    await desativar.click();
    await expect(page.locator('.alert-danger')).toContainText('Senha incorreta.');
    await page.reload();
    await expect(cartao.getByText('ATIVA', { exact: true })).toBeVisible();
  });

  await test.step('desligar comparação', async () => {
    await cartao.locator('#senhaReauth').fill(SENHA);
    await cartao.locator('#totpReauth').fill(codigo());
    await cartao.locator('#motivoPeso').fill('Balança em manutenção');
    await desativar.click();
    await expect(page.locator('.alert-ok')).toContainText('desativada');
    await page.reload();
    await expect(cartao.getByText('DESATIVADA', { exact: true })).toBeVisible();
  });
});

test('corrigir lançamento: estorna, recarrega os dados e registra de novo', async ({ page }) => {
  await entrarPelaPrimeiraVez(page, 'CONTROLE');
  await page.goto('/movimentacoes');
  const acoes = linhaDoHistorico(page, 'Retorno cheia', 'R007').getByRole('button', {
    name: 'Ações da movimentação R007',
  });
  // rolar fecha o menu: a rolagem precisa terminar antes do clique
  await acoes.scrollIntoViewIfNeeded();
  await acoes.click();
  await page.getByRole('button', { name: 'Corrigir lançamento' }).click();
  await page.getByLabel('Justificativa para corrigir lançamento').fill('Peso da NF digitado errado');
  await page.getByRole('button', { name: 'Estornar e editar' }).click();

  await expect(page.locator('.alert-ok')).toContainText('Lançamento estornado');
  await expect(page.locator('#mov-nf')).toHaveValue('NF-1003');
  await expect(page.locator('#mov-tara')).toHaveValue(/^2600/);
  // o bruto volta como o banco guarda; 10.940 - 2.600 = 8.340
  await page.locator('#mov-peso-nf').fill('8.340');
  await page.getByRole('button', { name: 'Registrar movimentação' }).click();

  await expect(page.locator('.alert-ok')).toContainText('registrada para a caçamba R007');
  await expect(linhaDoHistorico(page, 'Retorno cheia', 'R007').first()).toContainText('8.340,00 kg');
  await expect(page.locator('#mov-cacamba option', { hasText: 'R007' })).not.toContainText('Bloqueada');
});

test('corrigir NF da venda: a LOGISTICA não vê a ação; o CONTROLE corrige com justificativa', async ({ page }) => {
  const venda = linhaDoHistorico(page, 'Venda / coleta', 'R038');

  await test.step('LOGISTICA registra a venda com NF e não tem ação para corrigir', async () => {
    await entrarPelaPrimeiraVez(page, 'LOGISTICA');
    await page.goto('/movimentacoes');
    await page.getByRole('button', { name: 'Venda / coleta', exact: true }).click();
    const opcao = page.locator('#mov-cacamba option', { hasText: 'R038' });
    await page.locator('#mov-cacamba').selectOption(await opcao.getAttribute('value'));
    await page.locator('#mov-material').selectOption({ label: 'Material 3' });
    await page.locator('#mov-bruto').fill('11.000');
    await page.locator('#mov-nf').fill('NF-E2E-ERRADA');
    await page.getByRole('button', { name: 'Registrar movimentação' }).click();
    await expect(page.locator('.alert-ok')).toContainText('registrada para a caçamba R038');
    await expect(venda).toContainText('NF NF-E2E-ERRADA');
    await expect(venda.getByRole('button')).toHaveCount(0);
  });

  await page.context().clearCookies();
  await entrarPelaPrimeiraVez(page, 'CONTROLE');
  await page.goto('/movimentacoes');
  const acoes = venda.getByRole('button', { name: 'Ações da movimentação R038' });
  // rolar fecha o menu: a rolagem precisa terminar antes do clique
  await acoes.scrollIntoViewIfNeeded();
  await acoes.click();
  await page.getByRole('button', { name: 'Corrigir NF', exact: true }).click();
  const numero = page.getByLabel('Número da NF da venda');
  await expect(numero).toHaveValue('NF-E2E-ERRADA');
  await numero.fill('NF-E2E-CERTA');

  await test.step('justificativa curta é recusada', async () => {
    await page.getByLabel('Justificativa para corrigir a NF').fill('erro');
    await page.getByRole('button', { name: 'Salvar NF' }).click();
    await expect(page.locator('.alert-danger')).toContainText('justificativa com pelo menos 5 caracteres');
  });

  await test.step('com justificativa, o número novo fica gravado', async () => {
    await page.getByLabel('Justificativa para corrigir a NF').fill('Número digitado errado');
    await page.getByRole('button', { name: 'Salvar NF' }).click();
    await expect(page.locator('.alert-ok')).toContainText('NF corrigida para NF-E2E-CERTA.');
    await page.reload();
    await expect(venda).toContainText('NF NF-E2E-CERTA');
    await expect(page.getByText('NF-E2E-ERRADA')).toHaveCount(0);
  });
});

test('AUDITOR vê o histórico, mas não o formulário de lançamento', async ({ page }) => {
  await entrarPelaPrimeiraVez(page, 'AUDITOR');
  await page.goto('/movimentacoes');
  await expect(page.getByRole('cell', { name: 'R006', exact: true }).first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Novo lançamento' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Registrar movimentação' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Ações da movimentação/ })).toHaveCount(0);
});

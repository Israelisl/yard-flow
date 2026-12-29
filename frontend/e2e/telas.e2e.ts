import { expect, test, type Page } from '@playwright/test';
import { entrar, entrarPelaPrimeiraVez } from './apoio';

const linha = (page: Page, texto: string) =>
  page.getByRole('row').filter({ has: page.getByRole('cell', { name: texto, exact: true }) });

async function acaoDaLinha(page: Page, nome: string, acao: string) {
  const menu = page.getByRole('button', { name: `Ações de ${nome}`, exact: true });
  // rolar fecha o menu: a rolagem precisa terminar antes do clique
  await menu.scrollIntoViewIfNeeded();
  await menu.click();
  await page.getByRole('button', { name: acao, exact: true }).click();
}

test('cadastros: cria, edita, desativa e exclui; o que está em uso não sai', async ({ page }) => {
  await entrarPelaPrimeiraVez(page, 'ADMIN');
  await page.goto('/cadastros');

  await page.getByRole('button', { name: '+ Nova unidade externa' }).click();
  await page.locator('#cad-nome').fill('Obra E2E');
  await page.locator('#cad-tipo-parceiro').selectOption('CLIENTE');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.locator('.alert-ok')).toContainText('Cadastro criado');
  await expect(linha(page, 'Obra E2E')).toContainText('Cliente');

  await test.step('nome repetido é recusado sem fechar a janela', async () => {
    await page.getByRole('button', { name: '+ Nova unidade externa' }).click();
    await page.locator('#cad-nome').fill('obra e2e');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Já existe');
    await page.getByRole('button', { name: 'Cancelar' }).click();
  });

  await acaoDaLinha(page, 'Obra E2E', 'Editar');
  await page.locator('#cad-nome').fill('Obra E2E 2');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.locator('.alert-ok')).toContainText('Cadastro atualizado');

  await acaoDaLinha(page, 'Obra E2E 2', 'Desativar');
  await expect(linha(page, 'Obra E2E 2')).toContainText('Inativa');

  await acaoDaLinha(page, 'Obra E2E 2', 'Excluir');
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
  await expect(page.locator('.alert-ok')).toContainText('"Obra E2E 2" excluído');
  await expect(linha(page, 'Obra E2E 2')).toHaveCount(0);

  await test.step('unidade com histórico não é excluída', async () => {
    await acaoDaLinha(page, 'Unidade Externa 1', 'Excluir');
    await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
    await expect(page.locator('.alert-danger')).toContainText('Não é possível excluir');
    await expect(linha(page, 'Unidade Externa 1')).toBeVisible();
  });
});

test('cadastros: quem não é ADMIN não vê a tela', async ({ page }) => {
  await entrarPelaPrimeiraVez(page, 'CONTROLE');
  await page.goto('/cadastros');
  await expect(page.locator('.alert-danger')).toContainText('Acesso restrito a administradores');
  await expect(page.getByRole('table')).toHaveCount(0);
});

test('usuários: a conta criada entra com a senha temporária e, desativada, não entra mais', async ({
  page,
  browser,
}) => {
  const sufixo = Date.now();
  const [nome, email] = [`Pessoa ${sufixo}`, `novo-${sufixo}@demo.exemplo`];
  await entrarPelaPrimeiraVez(page, 'ADMIN');
  await page.goto('/usuarios');
  await page.locator('#uNome').fill(nome);
  await page.locator('#uEmail').fill(email);
  await page.locator('#uPerfil').selectOption('AUDITOR');
  await page.getByRole('button', { name: 'Criar usuário' }).click();
  await expect(page.locator('.alert-ok')).toContainText(email);
  const senha = await page.locator('.alert-ok code').innerText();
  await expect(linha(page, email)).toContainText('AUDITOR');

  const outra = await (await browser.newContext()).newPage();
  await entrar(outra, email, senha);
  await expect(outra.getByRole('heading', { name: 'Definir nova senha' })).toBeVisible();

  await acaoDaLinha(page, nome, 'Desativar');
  await page.getByRole('dialog').getByRole('button', { name: 'Desativar' }).click();
  await expect(page.locator('.alert-ok')).toContainText('Usuário desativado');
  await expect(linha(page, email)).toContainText('Inativo');

  await test.step('a sessão aberta cai e o login é recusado', async () => {
    await outra.goto('/dashboard');
    await expect(outra).toHaveURL(/\/login/);
    await entrar(outra, email, senha);
    await expect(outra.locator('.alert-danger')).toBeVisible();
    await expect(outra).toHaveURL(/\/login/);
  });
  await outra.context().close();
});

test('programações: compradora errada é recusada; a certa agenda, e o cancelamento pede confirmação', async ({
  page,
}) => {
  await entrarPelaPrimeiraVez(page, 'CONTROLE');
  await page.goto('/programacoes');
  const escolher = async (compradora: string) => {
    const opcao = page.locator('#prog-cacamba option', { hasText: 'P019' });
    await page.locator('#prog-cacamba').selectOption(await opcao.getAttribute('value'));
    await page.locator('#prog-compradora').selectOption({ label: compradora });
    await page.getByRole('button', { name: 'Agendar coleta' }).click();
  };

  await escolher('Compradora A');
  await expect(page.locator('.alert-danger')).toContainText('não compra Material 3');

  await escolher('Compradora B');
  await expect(page.locator('.alert-ok')).toContainText('Coleta agendada para a caçamba P019');
  await expect(linha(page, 'P019')).toContainText('Agendada');

  await linha(page, 'P019').getByRole('button', { name: 'Cancelar' }).click();
  await linha(page, 'P019').getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.locator('.alert-ok')).toContainText('cancelada');
  await expect(linha(page, 'P019')).toHaveCount(0);
  await page.locator('#prog-filtro-status').selectOption('CANCELADA');
  await expect(linha(page, 'P019').first()).toContainText('Cancelada');
});

test('chat: responde, respeita o perfil, mostra HTML como texto e fecha com Esc', async ({ page }) => {
  await entrarPelaPrimeiraVez(page, 'LOGISTICA');
  await page.getByRole('button', { name: /^Faça uma consulta/ }).click();
  const chat = page.getByRole('dialog', { name: 'Consulta operacional' });
  const perguntar = async (texto: string) => {
    await chat.getByLabel('Digite sua pergunta operacional').fill(texto);
    await chat.getByRole('button', { name: 'Enviar' }).click();
  };

  await chat.getByRole('button', { name: 'Resumo geral das caçambas' }).click();
  await expect(chat.locator('.chat-msg-bot').last()).toContainText('Resumo atual:');

  await perguntar('Quais caçambas estão bloqueadas por NF?');
  await expect(chat.locator('.chat-msg-danger').last()).toContainText('Seu perfil não tem permissão');

  await perguntar('<img src=x onerror="document.title=1"> vazias');
  await expect(chat.locator('.chat-msg-user').last()).toContainText('<img src=x');
  await expect(chat.locator('.chat-msg img')).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(chat).toHaveCount(0);
});

test('consulta: a pergunta pronta mostra o rótulo e a resposta', async ({ page }) => {
  await entrarPelaPrimeiraVez(page, 'AUDITOR');
  await page.goto('/consulta');
  await page.getByRole('button', { name: 'Quais coletas estão programadas?' }).click();
  const resposta = page.getByRole('region', { name: 'Resposta da consulta' });
  await expect(resposta).toContainText('Coletas programadas');
  await expect(resposta).toContainText(/Há \d+ coleta\(s\) programada\(s\)/);
});

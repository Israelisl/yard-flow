import { describe, expect, it } from 'vitest';
import { mainMigrar } from '../migrar';
import { exigirArg, exigirEnv, lerArg, recusarSenhaEmArgv } from './comum';
import { mainFaxinaSessoes } from './faxina-sessoes';
import { mainProvisionarEmpresa } from './provisionar-empresa';
import { mainReativarEmpresa } from './reativar-empresa';
import { mainRedefinirAdmin } from './redefinir-admin';
import { mainRoles } from './roles';
import { mainSuporteDono } from './suporte-dono';
import { mainSuspenderEmpresa } from './suspender-empresa';

describe('CLIs de banco: política anti-senha em argv e parsers', () => {
  it('nenhuma CLI aceita senha ou segredo em argv', async () => {
    const entradasProibidas = [
      ['--senha', 'secreta123'],
      ['--senha=secreta123'],
      ['--password', 'secreta123'],
      ['--pass=secreta123'],
      ['--secret=abc'],
      ['-p=123'],
    ];

    const funcoes = [
      mainMigrar,
      mainRoles,
      mainProvisionarEmpresa,
      mainSuspenderEmpresa,
      mainReativarEmpresa,
      mainRedefinirAdmin,
      mainFaxinaSessoes,
      mainSuporteDono,
    ];

    for (const fn of funcoes) {
      for (const argv of entradasProibidas) {
        await expect(fn(argv, {})).rejects.toThrow(/variável de ambiente/);
      }
    }
  });

  it('valida helpers recusarSenhaEmArgv, lerArg, exigirArg e exigirEnv', () => {
    expect(() => recusarSenhaEmArgv(['--codigo', 'demo'])).not.toThrow();
    expect(lerArg(['--codigo', 'demo', '--nome=Empresa'], 'codigo')).toBe('demo');
    expect(lerArg(['--codigo', 'demo', '--nome=Empresa'], 'nome')).toBe('Empresa');
    expect(lerArg(['--codigo', 'demo'], 'inexistente')).toBeUndefined();

    expect(exigirArg(['--codigo', 'demo'], 'codigo')).toBe('demo');
    expect(() => exigirArg([], 'codigo')).toThrow(/--codigo/);

    expect(exigirEnv('MINHA_VAR', { MINHA_VAR: ' ok ' })).toBe('ok');
    expect(() => exigirEnv('AUSENTE', {})).toThrow(/AUSENTE/);
  });
});

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ_REPO = resolve(__dirname, '../../..');

describe('Invariantes de segurança da infraestrutura de produção', () => {
  it('docker-compose.prod.yml mantém Postgres fechado em loopback, wal-init, WAL contínuo e TRUST_PROXY numérico', () => {
    const compose = readFileSync(resolve(RAIZ_REPO, 'docker-compose.prod.yml'), 'utf8');

    expect(compose).toContain('wal-init:');
    expect(compose).toContain('condition: service_completed_successfully');
    expect(compose).toContain('"127.0.0.1:5432:5432"');
    expect(compose).not.toMatch(/^\s*-\s*"?5432:5432"?\s*$/m);
    expect(compose).toContain('wal_level=replica');
    expect(compose).toContain('archive_mode=on');
    expect(compose).toContain('archive_timeout=300');
    expect(compose).not.toMatch(/TRUST_PROXY:\s*["']?true["']?/i);
    expect(compose).toContain('COOKIE_SECURE: "true"');
    expect(compose).toContain('API_URL: http://api:3000/api');
    expect(compose.match(/no-new-privileges:true/g)).toHaveLength(3);
    expect(compose.match(/^ {4}mem_limit:/gm)).toHaveLength(2);
    expect(compose.match(/^ {4}pids_limit:/gm)).toHaveLength(3);
    for (const nome of ['GOOGLE_APPS_SCRIPT_URL', 'GOOGLE_WEBHOOK_TOKEN', 'GOOGLE_ESPELHO_EMPRESA_ID']) {
      expect(compose).toContain(`${nome}: \${${nome}:-}`);
    }
  });

  it('scripts de backup usam criptografia autenticada (age), envio separado de WAL e teste versionado de imutabilidade', () => {
    const backup = readFileSync(resolve(RAIZ_REPO, 'infra/scripts/backup-criptografado.sh'), 'utf8');
    const restaurar = readFileSync(resolve(RAIZ_REPO, 'infra/scripts/restaurar-banco.sh'), 'utf8');
    const enviarWal = readFileSync(resolve(RAIZ_REPO, 'infra/scripts/enviar-wal.sh'), 'utf8');
    const imut = readFileSync(resolve(RAIZ_REPO, 'infra/scripts/testar-imutabilidade-backup.sh'), 'utf8');

    expect(backup).toContain('age -r');
    expect(backup).not.toContain('aes-256-cbc');
    expect(backup).toContain('mv -- "${ARQUIVO_FINAL}.tmp" "${ARQUIVO_FINAL}"');
    expect(backup.indexOf('umask 077')).toBeLessThan(backup.indexOf('mkdir -p'));
    expect(restaurar).toContain('RECOVERY_TARGET_TIME inválido');
    expect(restaurar).toContain('age -d -i');
    expect(restaurar).toContain('perder a chave privada');
    expect(restaurar).toContain('não pode conter aspas');
    expect(restaurar).toContain('cp \\"${WAL_ARCHIVE_DIR}/%f\\" \\"%p\\"');
    expect(enviarWal).toContain('WAL_DESTINO');
    expect(enviarWal).toContain('age -r');
    expect(imut).toContain('delete-object');
    expect(imut).toContain('--version-id');
    expect(imut).toContain('list-object-versions');
  });

  it('CI usa actions fixadas por commit, que uma tag movida não troca', () => {
    const ci = readFileSync(resolve(RAIZ_REPO, '.github/workflows/ci.yml'), 'utf8');
    const usos = ci.match(/uses: .+/g)!;
    for (const uso of usos) expect(uso).toMatch(/@[0-9a-f]{40} # v\d+/);
  });

  it('Dockerfiles rodam sem root, usam npm ci --ignore-scripts e não rodam migração no boot', () => {
    for (const caminho of ['backend/Dockerfile', 'frontend/Dockerfile']) {
      const conteudo = readFileSync(resolve(RAIZ_REPO, caminho), 'utf8');
      expect(conteudo).toContain('USER node');
      expect(conteudo).toContain('npm ci --ignore-scripts');
      expect(conteudo).not.toMatch(/^(CMD|ENTRYPOINT).*db:migrate/im);
    }
  });

  it('toda origem de COPY do contexto nos Dockerfiles existe no disco', () => {
    for (const [contexto, arquivo] of [
      ['backend', 'backend/Dockerfile'],
      ['frontend', 'frontend/Dockerfile'],
    ] as const) {
      const linhas = readFileSync(resolve(RAIZ_REPO, arquivo), 'utf8').split(/\r?\n/);
      for (const linha of linhas) {
        const trimmed = linha.trim();
        if (!trimmed.startsWith('COPY ') || trimmed.includes('--from=')) continue;
        const tokens = trimmed
          .replace(/^COPY\s+/, '')
          .split(/\s+/)
          .filter((t) => !t.startsWith('--'));
        const origens = tokens.slice(0, -1);
        for (const origem of origens) {
          if (origem === '.' || origem === './') continue;
          const caminhoReal = resolve(RAIZ_REPO, contexto, origem);
          expect(existsSync(caminhoReal), `Origem COPY ausente em ${arquivo}: ${origem}`).toBe(true);
        }
      }
    }
  });

  it('.dockerignore de backend e frontend bloqueia .env e .git', () => {
    for (const caminho of ['backend/.dockerignore', 'frontend/.dockerignore']) {
      const conteudo = readFileSync(resolve(RAIZ_REPO, caminho), 'utf8');
      expect(conteudo).toContain('.env');
      expect(conteudo).toContain('.git');
    }
  });
});

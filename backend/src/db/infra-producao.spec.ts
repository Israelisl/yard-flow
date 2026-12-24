import { existsSync, readdirSync, readFileSync } from 'node:fs';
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
    // obrigatória no Compose, a V1 nunca poderia sair depois da troca; quem barra a falta das duas é a API
    expect(compose).toContain('COFRE_CHAVE_V1: ${COFRE_CHAVE_V1:-}');
    expect(compose).toContain('COFRE_CHAVE_V2: ${COFRE_CHAVE_V2:-}');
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

  it('avisos de saúde entregam a URL ao curl fora do ps, rodam no CI e têm a linha do cron pronta no guia', () => {
    const script = readFileSync(resolve(RAIZ_REPO, 'infra/scripts/verificar-saude.sh'), 'utf8');
    const ci = readFileSync(resolve(RAIZ_REPO, '.github/workflows/ci.yml'), 'utf8');
    const guia = readFileSync(resolve(RAIZ_REPO, 'infra/OPERACAO-PRODUCAO.md'), 'utf8');

    expect(script).not.toMatch(/curl[^\n]*\$\{?(1|ALERTA_WEBHOOK_URL|HEARTBEAT_URL)/);
    expect(script).toContain('--config -');
    expect(script).not.toMatch(/set -[a-z]*x/);
    for (const limite of ['LIMITE_401=50', 'LIMITE_403=20', 'LIMITE_429=20', 'LIMITE_DISCO=80']) {
      expect(script).toContain(limite);
      expect(guia).toContain(limite);
    }
    expect(ci).toContain('bash infra/scripts/verificar-saude.sh');
    expect(guia).toMatch(
      /^\*\/10 \* \* \* \* root set -a; \. \/etc\/yard-flow\/alerta\.env; bash \S+\/verificar-saude\.sh 2>&1 \| logger/m,
    );
  });

  it('todo workflow usa actions fixadas por commit, que uma tag movida não troca, e nunca pull_request_target', () => {
    const pasta = resolve(RAIZ_REPO, '.github/workflows');
    const arquivos = readdirSync(pasta).filter((nome) => /\.ya?ml$/.test(nome));
    expect(arquivos).toEqual(expect.arrayContaining(['auditoria.yml', 'ci.yml']));
    for (const nome of arquivos) {
      const conteudo = readFileSync(resolve(pasta, nome), 'utf8');
      const usos = conteudo.match(/uses: .+/g)!;
      for (const uso of usos) expect(uso, nome).toMatch(/@[0-9a-f]{40} # v\d+/);
      expect(conteudo, nome).not.toContain('pull_request_target');
    }
  });

  it('auditoria semanal confere o checksum do Trivy antes de usar e não recebe segredo nem permissão de escrita', () => {
    const auditoria = readFileSync(resolve(RAIZ_REPO, '.github/workflows/auditoria.yml'), 'utf8');

    expect(auditoria).toMatch(/TRIVY_SHA256: [0-9a-f]{64}$/m);
    const conferencia = auditoria.indexOf('sha256sum --check --strict');
    expect(conferencia).toBeGreaterThan(auditoria.indexOf('releases/download/'));
    expect(conferencia).toBeLessThan(auditoria.indexOf('tar -xzf'));
    expect(auditoria).toContain('--severity HIGH,CRITICAL --ignore-unfixed --exit-code 1');
    expect(auditoria).not.toMatch(/secrets\.|github\.token|: write|continue-on-error/);
    const checkouts = auditoria.match(/actions\/checkout@/g)!;
    expect(auditoria.match(/persist-credentials: false/g)).toHaveLength(checkouts.length);
  });

  it('Dockerfiles rodam sem root, usam npm ci --ignore-scripts e não rodam migração no boot', () => {
    for (const caminho of ['backend/Dockerfile', 'frontend/Dockerfile']) {
      const conteudo = readFileSync(resolve(RAIZ_REPO, caminho), 'utf8');
      expect(conteudo).toContain('USER node');
      expect(conteudo).toContain('npm ci --ignore-scripts');
      expect(conteudo).not.toMatch(/^(CMD|ENTRYPOINT).*db:migrate/im);
    }
  });

  it('imagem final de backend e frontend sai atualizada, sem npm nem npx, e inicia direto pelo node', () => {
    for (const caminho of ['backend/Dockerfile', 'frontend/Dockerfile']) {
      const final = readFileSync(resolve(RAIZ_REPO, caminho), 'utf8')
        .split(/^FROM /m)
        .at(-1)!;
      const limpeza = final.indexOf('rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx');
      expect(limpeza, caminho).toBeGreaterThan(-1);
      expect(limpeza, caminho).toBeLessThan(final.indexOf('USER node'));
      expect(final, caminho).toContain('apk upgrade --no-cache');
      expect(final, caminho).toMatch(/^CMD \["node", /m);
    }
  });

  it('compose de produção usa a imagem própria do Postgres, atualizada e com su-exec no lugar do gosu', () => {
    const compose = readFileSync(resolve(RAIZ_REPO, 'docker-compose.prod.yml'), 'utf8');
    expect(compose).not.toMatch(/image:\s*["']?postgres:/);
    expect(compose.match(/^ {4}build: \.\/infra\/postgres$/gm)).toHaveLength(2);

    const dockerfile = readFileSync(resolve(RAIZ_REPO, 'infra/postgres/Dockerfile'), 'utf8');
    expect(dockerfile).toContain('FROM postgres:16-alpine');
    expect(dockerfile).toContain('apk upgrade --no-cache');
    expect(dockerfile).toContain('rm -f /usr/local/bin/gosu /usr/local/bin/su-exec');
    expect(dockerfile).toContain('ln -s /sbin/su-exec /usr/local/bin/gosu');
    const passos = dockerfile.split(/^RUN /m);
    expect(passos.filter((passo) => /rm -f .*gosu|ln -s .*gosu/.test(passo))).toHaveLength(2);

    const auditoria = readFileSync(resolve(RAIZ_REPO, '.github/workflows/auditoria.yml'), 'utf8');
    expect(auditoria).not.toContain('postgres:16-alpine');
    for (const caminho of ['backend/Dockerfile', 'frontend/Dockerfile', 'infra/postgres/Dockerfile']) {
      expect(auditoria).toContain(`- ${caminho}`);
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

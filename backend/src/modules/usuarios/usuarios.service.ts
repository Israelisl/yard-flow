import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, count, eq, isNull, sql } from 'drizzle-orm';
import { empresas, sessoes, usuarios } from '../../db/schema';
import { TenantDbService, type Transacao } from '../../db/tenant-db.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { exigirReautenticacaoRecente } from '../auth/auth.service';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { gerarSenhaTemporaria, VALIDADE_SENHA_TEMPORARIA_MS } from '../auth/mfa-totp';
import { hashSenha } from '../auth/senha';
import type { AtualizarUsuarioDto } from './dto/atualizar-usuario.dto';
import type { CriarUsuarioDto } from './dto/criar-usuario.dto';

const SEM_MFA = {
  mfaAtivo: false,
  mfaSegredo: null,
  mfaSegredoPendente: null,
  mfaUltimoPassoUsado: null,
  mfaFalhas: 0,
  mfaBloqueadoAte: null,
  mfaCodigosRecuperacao: [],
};

@Injectable()
export class UsuariosService {
  constructor(
    private readonly db: TenantDbService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async listar() {
    return this.db.emTransacao((tx) =>
      tx
        .select({
          id: usuarios.id,
          nome: usuarios.nome,
          email: usuarios.email,
          perfil: usuarios.perfil,
          ativo: usuarios.ativo,
          trocaSenhaObrigatoria: usuarios.trocaSenhaObrigatoria,
          mfaAtivo: usuarios.mfaAtivo,
          resetSolicitadoEm: usuarios.resetSolicitadoEm,
          criadoEm: usuarios.criadoEm,
        })
        .from(usuarios)
        .where(isNull(usuarios.excluidoEm)),
    );
  }

  async criarPeloAdmin(admin: UsuarioAutenticado, dto: CriarUsuarioDto) {
    // sessão furtada não cria uma conta que sobreviva ao encerramento dela
    exigirReautenticacaoRecente(admin);

    // Defesa em profundidade além do DTO: nenhum endpoint da empresa cria ADMIN (D14)
    if ((dto.perfil as string) === 'ADMIN') {
      throw new ForbiddenException({
        message: 'Apenas o responsável pela plataforma pode criar contas de administrador.',
        codigo: 'CRIACAO_ADMIN_BLOQUEADA',
      });
    }

    const emailNorm = dto.email.trim().toLowerCase();
    const senhaTemporaria = gerarSenhaTemporaria();
    const senhaHash = await hashSenha(senhaTemporaria);
    const senhaTemporariaExpiraEm = new Date(Date.now() + VALIDADE_SENHA_TEMPORARIA_MS);

    const criado = await this.db.emTransacao(async (tx) => {
      await this.exigirVagaDeUsuario(tx, admin.tenantId);

      await this.exigirEmailLivre(tx, emailNorm);

      const [novo] = await tx
        .insert(usuarios)
        .values({
          tenantId: admin.tenantId,
          nome: dto.nome.trim(),
          email: emailNorm,
          senhaHash,
          perfil: dto.perfil,
          ativo: true,
          trocaSenhaObrigatoria: true,
          senhaTemporariaExpiraEm,
        })
        .returning({
          id: usuarios.id,
          nome: usuarios.nome,
          email: usuarios.email,
          perfil: usuarios.perfil,
          ativo: usuarios.ativo,
          trocaSenhaObrigatoria: usuarios.trocaSenhaObrigatoria,
        });

      await this.auditoria.registrar(
        {
          tenantId: admin.tenantId,
          autorUsuarioId: admin.id,
          autorTipo: 'USUARIO',
          acao: 'USUARIO_CRIADO',
          alvoTipo: 'usuario',
          alvoId: String(novo.id),
          estadoNovo: { perfil: novo.perfil, trocaSenhaObrigatoria: true },
        },
        tx,
      );

      return novo;
    });

    return {
      usuario: criado,
      senhaTemporaria,
      senhaTemporariaExpiraEm: senhaTemporariaExpiraEm.toISOString(),
    };
  }

  async resetarSenhaPeloAdmin(admin: UsuarioAutenticado, alvoId: number) {
    exigirReautenticacaoRecente(admin);

    const senhaTemporaria = gerarSenhaTemporaria();
    const senhaHash = await hashSenha(senhaTemporaria);
    const senhaTemporariaExpiraEm = new Date(Date.now() + VALIDADE_SENHA_TEMPORARIA_MS);

    await this.db.emTransacao(async (tx) => {
      const alvo = await this.travarAlvoNaoAdmin(tx, alvoId);

      await tx
        .update(usuarios)
        .set({
          senhaHash,
          trocaSenhaObrigatoria: true,
          senhaTemporariaExpiraEm,
          resetSolicitadoEm: null,
        })
        .where(eq(usuarios.id, alvo.id));

      await this.revogarSessoes(tx, alvo.id);

      await this.auditoria.registrar(
        {
          tenantId: admin.tenantId,
          autorUsuarioId: admin.id,
          autorTipo: 'USUARIO',
          acao: 'SENHA_RESETADA',
          alvoTipo: 'usuario',
          alvoId: String(alvo.id),
        },
        tx,
      );
    });

    return {
      usuarioId: alvoId,
      senhaTemporaria,
      senhaTemporariaExpiraEm: senhaTemporariaExpiraEm.toISOString(),
    };
  }

  async atualizarPeloAdmin(admin: UsuarioAutenticado, alvoId: number, dto: AtualizarUsuarioDto) {
    exigirReautenticacaoRecente(admin);
    if ([dto.nome, dto.email, dto.perfil, dto.ativo].every((v) => v === undefined)) {
      throw new BadRequestException('Informe nome, e-mail, perfil ou ativo.');
    }

    return this.db.emTransacao(async (tx) => {
      // mesma ordem de travas da criação: vaga e e-mail da empresa antes da linha do usuário
      if (dto.ativo || dto.email !== undefined) await this.travarVagas(tx, admin.tenantId);
      const alvo = await this.travarAlvoNaoAdmin(tx, alvoId);
      if (dto.ativo && !alvo.ativo) await this.exigirVagaDeUsuario(tx, admin.tenantId);

      const novo = {
        nome: dto.nome ?? alvo.nome,
        email: dto.email?.toLowerCase() ?? alvo.email,
        perfil: dto.perfil ?? alvo.perfil,
        ativo: dto.ativo ?? alvo.ativo,
      };
      if (novo.email !== alvo.email) await this.exigirEmailLivre(tx, novo.email);
      await tx
        .update(usuarios)
        .set({ ...novo, ...(novo.ativo ? {} : { resetSolicitadoEm: null }) })
        .where(eq(usuarios.id, alvo.id));
      // corrigir só o nome não muda o acesso
      const mudouAcesso = novo.email !== alvo.email || novo.perfil !== alvo.perfil || novo.ativo !== alvo.ativo;
      if (mudouAcesso) await this.revogarSessoes(tx, alvo.id);
      await this.auditoria.registrar(
        {
          tenantId: admin.tenantId,
          autorUsuarioId: admin.id,
          autorTipo: 'USUARIO',
          acao: 'USUARIO_ATUALIZADO',
          alvoTipo: 'usuario',
          alvoId: String(alvo.id),
          estadoAnterior: { perfil: alvo.perfil, ativo: alvo.ativo },
          // a trilha não pode ser apagada: guarda que o dado pessoal mudou, não o valor
          estadoNovo: {
            perfil: novo.perfil,
            ativo: novo.ativo,
            camposAlterados: (['nome', 'email', 'perfil', 'ativo'] as const).filter((c) => novo[c] !== alvo[c]),
          },
        },
        tx,
      );
      return { id: alvo.id, ...novo };
    });
  }

  /** Tira o acesso para sempre e libera vaga e e-mail. Fica só o nome, que o histórico mostra. */
  async excluirPeloAdmin(admin: UsuarioAutenticado, alvoId: number) {
    exigirReautenticacaoRecente(admin);
    const senhaHash = await hashSenha(gerarSenhaTemporaria());

    return this.db.emTransacao(async (tx) => {
      const alvo = await this.travarAlvoNaoAdmin(tx, alvoId);
      await tx
        .update(usuarios)
        .set({
          ativo: false,
          excluidoEm: new Date(),
          resetSolicitadoEm: null,
          // sem "@": não coincide com e-mail que alguém possa cadastrar
          email: `excluido:${alvo.id}`,
          senhaHash,
          senhaTemporariaExpiraEm: null,
          ...SEM_MFA,
        })
        .where(eq(usuarios.id, alvo.id));
      await this.revogarSessoes(tx, alvo.id);
      await this.auditoria.registrar(
        {
          tenantId: admin.tenantId,
          autorUsuarioId: admin.id,
          autorTipo: 'USUARIO',
          acao: 'USUARIO_EXCLUIDO',
          alvoTipo: 'usuario',
          alvoId: String(alvo.id),
          estadoAnterior: { perfil: alvo.perfil, ativo: alvo.ativo },
        },
        tx,
      );
      return { usuarioId: alvo.id, excluido: true };
    });
  }

  async resetarMfaPeloAdmin(admin: UsuarioAutenticado, alvoId: number) {
    exigirReautenticacaoRecente(admin);

    return this.db.emTransacao(async (tx) => {
      const alvo = await this.travarAlvoNaoAdmin(tx, alvoId);
      await tx.update(usuarios).set(SEM_MFA).where(eq(usuarios.id, alvo.id));
      await this.revogarSessoes(tx, alvo.id);
      await this.auditoria.registrar(
        {
          tenantId: admin.tenantId,
          autorUsuarioId: admin.id,
          autorTipo: 'USUARIO',
          acao: 'MFA_RESETADO',
          alvoTipo: 'usuario',
          alvoId: String(alvo.id),
        },
        tx,
      );
      return { usuarioId: alvo.id, mfaAtivo: false };
    });
  }

  private async exigirEmailLivre(tx: Transacao, email: string) {
    const [existente] = await tx.select({ id: usuarios.id }).from(usuarios).where(eq(usuarios.email, email)).limit(1);
    if (existente) {
      throw new ConflictException({
        message: 'Já existe um usuário com este e-mail nesta empresa.',
        codigo: 'EMAIL_JA_CADASTRADO',
      });
    }
  }

  private async travarAlvoNaoAdmin(tx: Transacao, alvoId: number) {
    const [alvo] = await tx
      .select()
      .from(usuarios)
      .where(and(eq(usuarios.id, alvoId), isNull(usuarios.excluidoEm)))
      .limit(1)
      .for('update');
    if (!alvo) {
      throw new NotFoundException('Usuário não encontrado.');
    }
    if (alvo.perfil === 'ADMIN') {
      throw new ForbiddenException({
        message: 'Redefinição de administrador deve seguir o procedimento formal do dono da plataforma.',
        codigo: 'RESET_ADMIN_BLOQUEADO',
      });
    }
    return alvo;
  }

  private revogarSessoes(tx: Transacao, usuarioId: number) {
    return tx
      .update(sessoes)
      .set({ revogadaEm: new Date() })
      .where(and(eq(sessoes.usuarioId, usuarioId), isNull(sessoes.revogadaEm)));
  }

  /** Serializa criação/reativação por empresa: sem isto, pedidos paralelos passam do limite ou repetem o e-mail. */
  private travarVagas(tx: Transacao, tenantId: string) {
    return tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`usuarios:${tenantId}`}, 0))`);
  }

  private async exigirVagaDeUsuario(tx: Transacao, tenantId: string) {
    await this.travarVagas(tx, tenantId);
    const [empresa] = await tx
      .select({ limiteUsuarios: empresas.limiteUsuarios })
      .from(empresas)
      .where(eq(empresas.id, tenantId))
      .limit(1);
    const limite = empresa?.limiteUsuarios ?? 25;
    const [{ total }] = await tx.select({ total: count() }).from(usuarios).where(eq(usuarios.ativo, true));
    if (total >= limite) {
      throw new UnprocessableEntityException({
        message: `Limite de ${limite} usuários ativos da empresa atingido.`,
        codigo: 'LIMITE_USUARIOS_ATINGIDO',
      });
    }
  }
}

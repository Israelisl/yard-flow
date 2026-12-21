import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, count, eq, isNull } from 'drizzle-orm';
import { empresas, sessoes, usuarios } from '../../db/schema';
import { TenantDbService } from '../../db/tenant-db.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { exigirReautenticacaoRecente } from '../auth/auth.service';
import type { UsuarioAutenticado } from '../auth/auth.types';
import { gerarSenhaTemporaria, VALIDADE_SENHA_TEMPORARIA_MS } from '../auth/mfa-totp';
import { hashSenha } from '../auth/senha';
import type { CriarUsuarioDto } from './dto/criar-usuario.dto';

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
          criadoEm: usuarios.criadoEm,
        })
        .from(usuarios),
    );
  }

  async criarPeloAdmin(admin: UsuarioAutenticado, dto: CriarUsuarioDto) {
    // Defesa em profundidade além do DTO: nenhum endpoint da empresa cria ADMIN (D14)
    if ((dto.perfil as string) === 'ADMIN') {
      throw new ForbiddenException({
        message: 'Apenas o responsável pela plataforma pode criar contas de administrador.',
        codigo: 'CRIACAO_ADMIN_BLOQUEADA',
      });
    }

    const [empresa] = await this.db.semContextoGlobal((g) =>
      g
        .select({ limiteUsuarios: empresas.limiteUsuarios })
        .from(empresas)
        .where(eq(empresas.id, admin.tenantId))
        .limit(1),
    );
    const limite = empresa?.limiteUsuarios ?? 25;

    const emailNorm = dto.email.trim().toLowerCase();
    const senhaTemporaria = gerarSenhaTemporaria();
    const senhaHash = await hashSenha(senhaTemporaria);
    const senhaTemporariaExpiraEm = new Date(Date.now() + VALIDADE_SENHA_TEMPORARIA_MS);

    const criado = await this.db.emTransacao(async (tx) => {
      const [{ total }] = await tx.select({ total: count() }).from(usuarios);
      if (total >= limite) {
        throw new UnprocessableEntityException({
          message: `Limite de ${limite} usuários da empresa atingido.`,
          codigo: 'LIMITE_USUARIOS_ATINGIDO',
        });
      }

      const [existente] = await tx
        .select({ id: usuarios.id })
        .from(usuarios)
        .where(eq(usuarios.email, emailNorm))
        .limit(1);
      if (existente) {
        throw new ConflictException({
          message: 'Já existe um usuário com este e-mail nesta empresa.',
          codigo: 'EMAIL_JA_CADASTRADO',
        });
      }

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
      const [alvo] = await tx.select().from(usuarios).where(eq(usuarios.id, alvoId)).limit(1);
      if (!alvo) {
        throw new NotFoundException('Usuário não encontrado.');
      }
      if (alvo.perfil === 'ADMIN') {
        throw new ForbiddenException({
          message: 'Redefinição de administrador deve seguir o procedimento formal do dono da plataforma.',
          codigo: 'RESET_ADMIN_BLOQUEADO',
        });
      }

      await tx
        .update(usuarios)
        .set({
          senhaHash,
          trocaSenhaObrigatoria: true,
          senhaTemporariaExpiraEm,
        })
        .where(eq(usuarios.id, alvo.id));

      // Revoga todas as sessões abertas do usuário resetado (D6)
      await tx
        .update(sessoes)
        .set({ revogadaEm: new Date() })
        .where(and(eq(sessoes.usuarioId, alvo.id), isNull(sessoes.revogadaEm)));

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
}

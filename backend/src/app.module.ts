import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { chaveThrottleEmpresa, TenantThrottlerGuard } from './common/guards/tenant-throttler.guard';
import { TenantContextInterceptor } from './common/interceptors/tenant-context.interceptor';
import { validateEnv } from './config/env.validation';
import { DatabaseModule } from './db/db.module';
import { AuditoriaModule } from './modules/auditoria/auditoria.module';
import { AuthModule } from './modules/auth/auth.module';
import { ConfiguracoesModule } from './modules/configuracoes/configuracoes.module';
import { JwtAuthGuard } from './modules/auth/jwt-auth.guard';
import { PerfisGuard } from './modules/auth/perfis.guard';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { HealthModule } from './modules/health/health.module';
import { SubcontratadasModule } from './modules/subcontratadas/subcontratadas.module';
import { SuporteModule } from './modules/suporte/suporte.module';
import { LocaisModule } from './modules/locais/locais.module';
import { MateriaisModule } from './modules/materiais/materiais.module';
import { CompradorasModule } from './modules/compradoras/compradoras.module';
import { TransportadorasModule } from './modules/transportadoras/transportadoras.module';
import { CacambasModule } from './modules/cacambas/cacambas.module';
import { ConsultaIaModule } from './modules/consulta-ia/consulta-ia.module';
import { MovimentacoesModule } from './modules/movimentacoes/movimentacoes.module';
import { ProgramacoesModule } from './modules/programacoes/programacoes.module';
import { RelatoriosModule } from './modules/relatorios/relatorios.module';
import { SheetsMirrorModule } from './modules/integracoes/sheets/sheets-mirror.module';
import { UsuariosModule } from './modules/usuarios/usuarios.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    ThrottlerModule.forRoot({
      throttlers: [
        { name: 'default', ttl: 60_000, limit: 200 },
        { name: 'empresa', ttl: 60_000, limit: 1_000, getTracker: chaveThrottleEmpresa },
      ],
      errorMessage: 'Muitas tentativas. Aguarde um minuto e tente de novo.',
    }),
    DatabaseModule,
    AuditoriaModule,
    AuthModule,
    ConfiguracoesModule,
    HealthModule,
    DashboardModule,
    SubcontratadasModule,
    LocaisModule,
    MateriaisModule,
    CompradorasModule,
    TransportadorasModule,
    CacambasModule,
    ConsultaIaModule,
    MovimentacoesModule,
    ProgramacoesModule,
    RelatoriosModule,
    SheetsMirrorModule,
    SuporteModule,
    UsuariosModule,
  ],
  providers: [
    // JwtAuthGuard primeiro para expor req.user.tenantId ao TenantThrottlerGuard nas rotas autenticadas
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: TenantThrottlerGuard },
    { provide: APP_GUARD, useClass: PerfisGuard },
    { provide: APP_INTERCEPTOR, useClass: TenantContextInterceptor },
  ],
})
export class AppModule {}

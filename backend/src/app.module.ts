import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validateEnv } from './config/env.validation';
import { DatabaseModule } from './db/db.module';
import { AuthModule } from './modules/auth/auth.module';
import { JwtAuthGuard } from './modules/auth/jwt-auth.guard';
import { PerfisGuard } from './modules/auth/perfis.guard';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { HealthModule } from './modules/health/health.module';
import { SubcontratadasModule } from './modules/subcontratadas/subcontratadas.module';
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

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 200 }],
      errorMessage: 'Muitas tentativas. Aguarde um minuto e tente de novo.',
    }),
    DatabaseModule,
    AuthModule,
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
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PerfisGuard },
  ],
})
export class AppModule {}

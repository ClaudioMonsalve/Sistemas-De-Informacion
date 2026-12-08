import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { IncidenciasModule } from './incidencias/incidencias.module';
import { PrismaService } from './prisma/prisma.service';

@Module({
  imports: [AuthModule, IncidenciasModule],
  controllers: [AppController],
  providers: [AppService, PrismaService],
})
export class AppModule {}

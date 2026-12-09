import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MailModule } from '../mail/mail.module';
import { PrismaService } from '../prisma/prisma.service';
import { IncidenciasController } from './incidencias.controller';
import { IncidenciasService } from './incidencias.service';

@Module({
  imports: [AuthModule, MailModule],
  controllers: [IncidenciasController],
  providers: [IncidenciasService, PrismaService],
})
export class IncidenciasModule {}

import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser, getJwtSecret } from './jwt-auth.guard';

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  private inferCodigoCuadrilla(correo: string, nombre: string, rol: string): string | null {
    if (rol !== 'cuadrilla') return null;
    const text = `${correo} ${nombre}`.toUpperCase();
    if (text.includes('ASEO-01') || text.includes('ASEO01')) return 'ASEO-01';
    if (text.includes('ALUM-01') || text.includes('ALUM01')) return 'ALUM-01';
    if (text.includes('PARQ-01') || text.includes('PARQ01')) return 'PARQ-01';
    if (text.includes('OPER-02') || text.includes('OPER02')) return 'OPER-02';
    return null;
  }

  async login(correo: string, password: string) {
    const emailNorm = (correo || '').trim().toLowerCase();
    const passNorm = password || '';

    if (!emailNorm || !passNorm) {
      throw new UnauthorizedException('Ingresa correo y contraseña.');
    }

    const usuario = await this.prisma.usuarios.findUnique({
      where: { correo: emailNorm },
    });

    if (!usuario || usuario.activo === false) {
      throw new UnauthorizedException('Credenciales inválidas o cuenta inactiva.');
    }

    const storedPassword = usuario.password || '';
    const isBcrypt =
      storedPassword.startsWith('$2a$') ||
      storedPassword.startsWith('$2b$') ||
      storedPassword.startsWith('$2y$');

    const passwordMatch = isBcrypt
      ? await bcrypt.compare(passNorm, storedPassword)
      : passNorm === storedPassword;

    if (!passwordMatch) {
      throw new UnauthorizedException('Correo o contraseña incorrectos.');
    }

    let codigoCuadrilla = this.inferCodigoCuadrilla(
      usuario.correo,
      usuario.nombre,
      usuario.rol,
    );

    if (usuario.rol === 'cuadrilla' && !codigoCuadrilla) {
      const matchCuadrilla = await this.prisma.cuadrillas.findFirst({
        where: {
          responsable: {
            contains: usuario.nombre.split('(')[0].trim(),
            mode: 'insensitive',
          },
        },
      });
      codigoCuadrilla = matchCuadrilla?.codigo_cuadrilla || null;
    }

    const userPayload: AuthenticatedUser = {
      id_usuario: usuario.id_usuario,
      nombre: usuario.nombre,
      correo: usuario.correo,
      rol: usuario.rol,
      codigo_cuadrilla: codigoCuadrilla,
    };

    const access_token = jwt.sign(
      {
        sub: usuario.id_usuario,
        nombre: usuario.nombre,
        correo: usuario.correo,
        rol: usuario.rol,
        codigo_cuadrilla: codigoCuadrilla,
      },
      getJwtSecret(),
      { expiresIn: '12h' },
    );

    return {
      access_token,
      user: userPayload,
    };
  }

  async me(id_usuario: number) {
    const usuario = await this.prisma.usuarios.findUnique({
      where: { id_usuario },
      select: {
        id_usuario: true,
        nombre: true,
        correo: true,
        rol: true,
        activo: true,
      },
    });
    if (!usuario || usuario.activo === false) {
      throw new UnauthorizedException('Usuario no encontrado o inactivo.');
    }
    return {
      ...usuario,
      codigo_cuadrilla: this.inferCodigoCuadrilla(
        usuario.correo,
        usuario.nombre,
        usuario.rol,
      ),
    };
  }
}

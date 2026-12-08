import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as jwt from 'jsonwebtoken';

export interface AuthenticatedUser {
  id_usuario: number;
  nombre: string;
  correo: string;
  rol: string;
  codigo_cuadrilla: string | null;
}

export const getJwtSecret = () =>
  process.env.JWT_SECRET || 'coquimbo-aseo-ornato-jwt-secret-2026';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const authHeader: string | undefined = request.headers?.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException(
        'Token de autenticación requerido. Inicia sesión con tu cuenta municipal.',
      );
    }

    const token = authHeader.slice(7).trim();
    try {
      const decoded = jwt.verify(token, getJwtSecret()) as jwt.JwtPayload;
      request.user = {
        id_usuario: Number(decoded.sub),
        nombre: String(decoded.nombre || ''),
        correo: String(decoded.correo || ''),
        rol: String(decoded.rol || ''),
        codigo_cuadrilla: decoded.codigo_cuadrilla
          ? String(decoded.codigo_cuadrilla)
          : null,
      } satisfies AuthenticatedUser;
      return true;
    } catch {
      throw new UnauthorizedException(
        'Sesión expirada o token inválido. Por favor vuelve a iniciar sesión.',
      );
    }
  }
}

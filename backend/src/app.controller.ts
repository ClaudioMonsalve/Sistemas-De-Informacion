import { Controller, Get, NotFoundException, Res } from '@nestjs/common';
import type { Response } from 'express';
import { existsSync } from 'fs';
import { join } from 'path';

@Controller()
export class AppController {
  private resolverArchivoFrontend(nombre: 'index.html' | 'app.js'): string {
    const candidatos = [
      join(process.cwd(), '..', nombre),
      join(process.cwd(), 'public', nombre),
      join(process.cwd(), nombre),
    ];
    for (const ruta of candidatos) {
      if (existsSync(ruta)) return ruta;
    }
    throw new NotFoundException(`Archivo frontend no encontrado: ${nombre}`);
  }

  @Get(['/', 'index.html', 'panel', 'cuadrilla'])
  serveFrontend(@Res() res: Response) {
    return res.sendFile(this.resolverArchivoFrontend('index.html'));
  }

  @Get('app.js')
  serveAppJs(@Res() res: Response) {
    res.type('application/javascript; charset=utf-8');
    return res.sendFile(this.resolverArchivoFrontend('app.js'));
  }

  @Get('health')
  health() {
    return { status: 'ok', service: 'coquimbo-incidencias-api' };
  }
}

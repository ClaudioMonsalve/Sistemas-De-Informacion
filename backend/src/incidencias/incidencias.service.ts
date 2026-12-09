import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateIncidenciaDto } from './dto/create-incidencia.dto';
import { CoordinacionDto } from './dto/update-incidencia.dto';

export const CATEGORIA_A_CUADRILLA: Record<string, string> = {
  Aseo: 'ASEO-01',
  'Alumbrado Público': 'ALUM-01',
  'Parques y Jardines': 'PARQ-01',
  Operaciones: 'OPER-02',
};

export const CATEGORIA_A_DEPTO: Record<string, number> = {
  Aseo: 1,
  'Alumbrado Público': 2,
  'Parques y Jardines': 3,
  Operaciones: 4,
};

@Injectable()
export class IncidenciasService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly mailService?: MailService,
  ) {}

  esDentroDeCoquimbo(lat: number, lng: number): boolean {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
    const enCajaGeneral =
      lat >= -30.35 && lat <= -29.931 && lng >= -71.55 && lng <= -71.15;
    const esBordeSurLaSerena = lat > -29.94 && lng > -71.26;
    return enCajaGeneral && !esBordeSurLaSerena;
  }

  private async generarCodigoSeguimiento(): Promise<string> {
    const ultima = await this.prisma.incidencias.findFirst({
      orderBy: { id_incidencia: 'desc' },
      select: { id_incidencia: true },
    });
    const nextNum = (ultima?.id_incidencia ?? 200) + 1;
    const padded = String(nextNum).padStart(4, '0');
    return `CQ-2026-${padded}`;
  }

  private readonly includeRelations = {
    departamentos: true,
    ordenes_trabajo: {
      include: {
        cuadrillas: true,
      },
    },
  };

  async create(
    dto: CreateIncidenciaDto,
    file?: Express.Multer.File,
  ) {
    const descripcion = (dto.descripcion || '').trim();
    const categoria = (dto.categoria || '').trim();
    const sector = (dto.sector || '').trim();
    const correo = (dto.correo_ciudadano || '').trim();
    const latitud = Number(dto.latitud);
    const longitud = Number(dto.longitud);

    if (!categoria) {
      throw new BadRequestException('Debes seleccionar una categoría válida.');
    }
    if (!sector || sector.length < 3) {
      throw new BadRequestException('Debes indicar el sector o referencia territorial.');
    }
    if (descripcion.length < 20) {
      throw new BadRequestException(
        'Error Validación 3: La descripción detallada debe tener al menos 20 caracteres.',
      );
    }
    if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
      throw new BadRequestException('Ingresa un correo electrónico válido.');
    }
    if (!Number.isFinite(latitud) || !Number.isFinite(longitud)) {
      throw new BadRequestException('Coordenadas GPS inválidas.');
    }

    const fotoInicialUrl = file
      ? `/uploads/${file.filename}`
      : (dto.foto_inicial_url || '').trim();

    if (!fotoInicialUrl) {
      throw new BadRequestException(
        'Error Validación 2: La fotografía de evidencia inicial (.jpg o .png) es obligatoria.',
      );
    }

    if (!/\.(jpg|jpeg|png)$/i.test(fotoInicialUrl)) {
      throw new BadRequestException(
        'Error Validación 2: Solo se admiten imágenes en formato .jpg o .png.',
      );
    }

    const dentroCoquimbo = this.esDentroDeCoquimbo(latitud, longitud);
    const codigo =
      dto.codigo_seguimiento && dto.codigo_seguimiento.trim()
        ? dto.codigo_seguimiento.trim().toUpperCase()
        : await this.generarCodigoSeguimiento();

    const idDepartamento = CATEGORIA_A_DEPTO[categoria] ?? null;

    const creada = await this.prisma.incidencias.create({
      data: {
        codigo_seguimiento: codigo,
        categoria,
        sector,
        latitud,
        longitud,
        dentro_de_coquimbo: dentroCoquimbo,
        descripcion,
        correo_ciudadano: correo || null,
        jurisdiccion_valida: dentroCoquimbo,
        gravedad: 'Rutina',
        estado: dentroCoquimbo ? 'Ingresada' : 'Descartada_GPS',
        foto_inicial_url: fotoInicialUrl,
        id_departamento: idDepartamento,
      },
      include: this.includeRelations,
    });

    if (dentroCoquimbo && creada.correo_ciudadano) {
      void this.mailService?.enviarConfirmacionIngreso({
        destinatario: creada.correo_ciudadano,
        codigoSeguimiento: creada.codigo_seguimiento,
        categoria: creada.categoria,
        sector: creada.sector,
        descripcion: creada.descripcion,
      });
    }

    return {
      ...creada,
      bloqueado_gps: !dentroCoquimbo,
    };
  }

  async findByCodigoSeguimiento(codigo: string) {
    const clean = (codigo || '').trim().toUpperCase();
    if (!clean) {
      throw new BadRequestException('Ingresa un código de seguimiento.');
    }

    const incidencia = await this.prisma.incidencias.findUnique({
      where: { codigo_seguimiento: clean },
      include: this.includeRelations,
    });

    if (!incidencia) {
      throw new NotFoundException(
        `No se encontró ningún reporte con el código "${clean}".`,
      );
    }

    return incidencia;
  }

  async findAllOperational() {
    // Regla BPMN: Los reportes descartados por GPS (dentro_de_coquimbo = false) NO se listan en bandejas operativas
    return this.prisma.incidencias.findMany({
      where: {
        dentro_de_coquimbo: true,
        NOT: {
          estado: 'Descartada_GPS',
        },
      },
      include: this.includeRelations,
      orderBy: {
        id_incidencia: 'desc',
      },
    });
  }

  async findCuadrillas() {
    return this.prisma.cuadrillas.findMany({
      include: {
        departamentos: true,
      },
      orderBy: {
        id_cuadrilla: 'asc',
      },
    });
  }

  async findOne(id: number) {
    const incidencia = await this.prisma.incidencias.findUnique({
      where: { id_incidencia: id },
      include: this.includeRelations,
    });
    if (!incidencia) {
      throw new NotFoundException(`Incidencia #${id} no encontrada.`);
    }
    return incidencia;
  }

  // ROL: analista_infraestructura
  async evaluarPertinencia(id: number, aprobar: boolean) {
    const incidencia = await this.findOne(id);

    if (!incidencia.dentro_de_coquimbo || incidencia.estado === 'Descartada_GPS') {
      throw new BadRequestException(
        'No es posible gestionar reportes bloqueados por geofencing GPS.',
      );
    }

    const estadosBloqueados = [
      'Asignada',
      'En reparación',
      'Pendiente de validación',
      'Cerrada',
    ];
    if (incidencia.estado && estadosBloqueados.includes(incidencia.estado)) {
      throw new BadRequestException(
        `No se puede cambiar pertinencia cuando el reporte está en estado "${incidencia.estado}".`,
      );
    }

    return this.prisma.incidencias.update({
      where: { id_incidencia: id },
      data: {
        jurisdiccion_valida: aprobar,
        estado: aprobar ? 'Validada' : 'Descartada',
      },
      include: this.includeRelations,
    });
  }

  // ROL: coordinador_obras
  async coordinar(id: number, dto: CoordinacionDto) {
    const incidencia = await this.findOne(id);

    if (!incidencia.dentro_de_coquimbo || incidencia.estado === 'Descartada_GPS') {
      throw new BadRequestException(
        'Este reporte fue bloqueado por geofencing GPS.',
      );
    }
    if (incidencia.estado === 'Ingresada') {
      throw new BadRequestException(
        'El Analista de Infraestructura debe aprobar la pertinencia antes de coordinar la orden.',
      );
    }
    if (incidencia.estado === 'Descartada') {
      throw new BadRequestException(
        'No se puede coordinar una incidencia descartada por el analista.',
      );
    }

    const dataToUpdate: Record<string, any> = {};

    if (dto.gravedad !== undefined) {
      if (dto.gravedad !== 'Crítica' && dto.gravedad !== 'Rutina') {
        throw new BadRequestException('La gravedad debe ser "Crítica" o "Rutina".');
      }
      dataToUpdate.gravedad = dto.gravedad;
    }

    if (dto.accion === 'espera') {
      if (
        incidencia.estado === 'En reparación' ||
        incidencia.estado === 'Pendiente de validación' ||
        incidencia.estado === 'Cerrada'
      ) {
        throw new BadRequestException(
          `No se puede pasar a "En espera" desde el estado "${incidencia.estado}".`,
        );
      }
      dataToUpdate.estado = 'En espera';
    } else if (dto.accion === 'asignar') {
      if (
        incidencia.estado === 'En reparación' ||
        incidencia.estado === 'Pendiente de validación' ||
        incidencia.estado === 'Cerrada'
      ) {
        throw new BadRequestException(
          `No se puede reasignar una orden en estado "${incidencia.estado}".`,
        );
      }

      const idCuadrilla = Number(dto.id_cuadrilla);
      if (!Number.isInteger(idCuadrilla)) {
        throw new BadRequestException('Debes seleccionar una cuadrilla válida.');
      }

      const cuadrilla = await this.prisma.cuadrillas.findUnique({
        where: { id_cuadrilla: idCuadrilla },
      });
      if (!cuadrilla) {
        throw new NotFoundException('La cuadrilla seleccionada no existe.');
      }

      const codigoEsperado = CATEGORIA_A_CUADRILLA[incidencia.categoria];
      if (!codigoEsperado) {
        throw new BadRequestException(
          `La categoría "${incidencia.categoria}" no corresponde a una cuadrilla municipal operativa.`,
        );
      }
      if (cuadrilla.codigo_cuadrilla !== codigoEsperado) {
        throw new BadRequestException(
          `Regla BPMN: La categoría "${incidencia.categoria}" solo puede asignarse a la cuadrilla ${codigoEsperado}.`,
        );
      }

      await this.prisma.ordenes_trabajo.upsert({
        where: { id_incidencia: id },
        update: {
          id_cuadrilla: idCuadrilla,
          fecha_asignacion: new Date(),
        },
        create: {
          id_incidencia: id,
          id_cuadrilla: idCuadrilla,
          fecha_asignacion: new Date(),
        },
      });

      dataToUpdate.estado = 'Asignada';
    } else if (dto.accion === 'validar_cierre') {
      if (incidencia.estado !== 'Pendiente de validación') {
        throw new BadRequestException(
          'Solo se pueden validar para cierre las órdenes en estado "Pendiente de validación".',
        );
      }
      if (!incidencia.ordenes_trabajo?.foto_final_url) {
        throw new BadRequestException(
          'Bloqueo de cierre: Falta la evidencia fotográfica final de la cuadrilla.',
        );
      }

      await this.prisma.ordenes_trabajo.update({
        where: { id_incidencia: id },
        data: { fecha_cierre: new Date() },
      });

      dataToUpdate.estado = 'Cerrada';
    } else if (dto.accion === 'rechazar_cierre') {
      if (incidencia.estado !== 'Pendiente de validación') {
        throw new BadRequestException(
          'Solo se pueden devolver órdenes en estado "Pendiente de validación".',
        );
      }
      dataToUpdate.estado = 'En reparación';
    }

    if (Object.keys(dataToUpdate).length === 0) {
      return this.findOne(id);
    }

    const actualizada = await this.prisma.incidencias.update({
      where: { id_incidencia: id },
      data: dataToUpdate,
      include: this.includeRelations,
    });

    if (
      dto.accion === 'validar_cierre' &&
      actualizada.estado === 'Cerrada' &&
      actualizada.correo_ciudadano
    ) {
      void this.mailService?.enviarNotificacionCierre({
        destinatario: actualizada.correo_ciudadano,
        codigoSeguimiento: actualizada.codigo_seguimiento,
        categoria: actualizada.categoria,
        sector: actualizada.sector,
        cuadrilla: actualizada.ordenes_trabajo?.cuadrillas?.codigo_cuadrilla,
        comentarioCierre: actualizada.ordenes_trabajo?.comentario_cierre,
      });
    }

    return actualizada;
  }

  // ROL: cuadrilla -> Iniciar Reparación
  async iniciarReparacion(id: number) {
    const incidencia = await this.findOne(id);
    if (incidencia.estado !== 'Asignada') {
      throw new BadRequestException(
        `Solo se puede iniciar reparación en órdenes en estado "Asignada" (actual: "${incidencia.estado}").`,
      );
    }
    if (!incidencia.ordenes_trabajo) {
      throw new BadRequestException(
        'Esta incidencia no tiene una orden de trabajo asignada.',
      );
    }

    return this.prisma.incidencias.update({
      where: { id_incidencia: id },
      data: { estado: 'En reparación' },
      include: this.includeRelations,
    });
  }

  // ROL: cuadrilla -> Enviar a Validación con foto final obligatoria
  async enviarAValidacion(
    id: number,
    comentarioCierre: string,
    file?: Express.Multer.File,
  ) {
    const incidencia = await this.findOne(id);
    if (
      incidencia.estado !== 'En reparación' &&
      incidencia.estado !== 'Asignada'
    ) {
      throw new BadRequestException(
        `Solo las órdenes "Asignada" o "En reparación" pueden enviarse a validación (actual: "${incidencia.estado}").`,
      );
    }
    if (!incidencia.ordenes_trabajo) {
      throw new BadRequestException(
        'Esta incidencia no tiene una orden de trabajo asignada.',
      );
    }
    if (!file) {
      throw new BadRequestException(
        'Bloqueo de envío: Debes adjuntar obligatoriamente la fotografía del "Después" (.jpg o .png).',
      );
    }

    const comentario = (comentarioCierre || '').trim();
    if (comentario.length < 10) {
      throw new BadRequestException(
        'Ingresa un comentario técnico de al menos 10 caracteres describiendo el trabajo realizado.',
      );
    }

    const fotoFinalUrl = `/uploads/${file.filename}`;

    await this.prisma.ordenes_trabajo.update({
      where: { id_incidencia: id },
      data: {
        foto_final_url: fotoFinalUrl,
        comentario_cierre: comentario,
      },
    });

    return this.prisma.incidencias.update({
      where: { id_incidencia: id },
      data: { estado: 'Pendiente de validación' },
      include: this.includeRelations,
    });
  }
}

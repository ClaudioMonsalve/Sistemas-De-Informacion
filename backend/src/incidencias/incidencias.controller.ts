import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CreateIncidenciaDto } from './dto/create-incidencia.dto';
import {
  CoordinacionDto,
  EnviarValidacionDto,
  PertinenciaDto,
} from './dto/update-incidencia.dto';
import { IncidenciasService } from './incidencias.service';

const crearMulterOptions = (prefix: string) => ({
  storage: diskStorage({
    destination: join(process.cwd(), 'uploads'),
    filename: (_req, file, cb) => {
      const ext = extname(file.originalname).toLowerCase() || '.jpg';
      const uniqueName = `${prefix}-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`;
      cb(null, uniqueName);
    },
  }),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB
  },
  fileFilter: (
    _req: any,
    file: Express.Multer.File,
    cb: (error: Error | null, acceptFile: boolean) => void,
  ) => {
    const ext = extname(file.originalname).toLowerCase();
    const mimeOk = file.mimetype === 'image/jpeg' || file.mimetype === 'image/png';
    const extOk = ext === '.jpg' || ext === '.jpeg' || ext === '.png';
    if (!mimeOk || !extOk) {
      return cb(
        new BadRequestException(
          'Error Validación 2: Solo se admiten archivos de imagen .jpg o .png.',
        ),
        false,
      );
    }
    cb(null, true);
  },
});

@Controller('incidencias')
export class IncidenciasController {
  constructor(private readonly incidenciasService: IncidenciasService) {}

  // ==================== RUTAS PÚBLICAS CIUDADANAS ====================
  @Post()
  @UseInterceptors(FileInterceptor('foto', crearMulterOptions('inicial')))
  create(
    @Body() createIncidenciaDto: CreateIncidenciaDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.incidenciasService.create(createIncidenciaDto, file);
  }

  @Get('seguimiento/:codigo')
  findByCodigo(@Param('codigo') codigo: string) {
    return this.incidenciasService.findByCodigoSeguimiento(codigo);
  }

  // ==================== RUTAS OPERATIVAS PROTEGIDAS ====================
  @Get('cuadrillas')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    'analista_infraestructura',
    'coordinador_obras',
    'cuadrilla',
    'administrador',
  )
  findCuadrillas() {
    return this.incidenciasService.findCuadrillas();
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    'analista_infraestructura',
    'coordinador_obras',
    'cuadrilla',
    'administrador',
  )
  findAllOperational() {
    return this.incidenciasService.findAllOperational();
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    'analista_infraestructura',
    'coordinador_obras',
    'cuadrilla',
    'administrador',
  )
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.incidenciasService.findOne(id);
  }

  // Analista de Infraestructura: aprobar pertinencia -> Validada | descartar -> Descartada
  @Patch(':id/pertinencia')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('analista_infraestructura')
  evaluarPertinencia(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PertinenciaDto,
  ) {
    return this.incidenciasService.evaluarPertinencia(id, Boolean(dto.aprobar));
  }

  // Coordinador de Obras: gravedad, En espera (24h), asignar cuadrilla por categoría, validar cierre -> Cerrada
  @Patch(':id/coordinacion')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('coordinador_obras')
  coordinar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CoordinacionDto,
  ) {
    return this.incidenciasService.coordinar(id, dto);
  }

  // Cuadrilla: iniciar reparación -> En reparación
  @Patch(':id/iniciar-reparacion')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('cuadrilla')
  iniciarReparacion(@Param('id', ParseIntPipe) id: number) {
    return this.incidenciasService.iniciarReparacion(id);
  }

  // Cuadrilla: enviar a validación con foto final obligatoria -> Pendiente de validación
  @Patch(':id/enviar-validacion')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('cuadrilla')
  @UseInterceptors(FileInterceptor('foto_final', crearMulterOptions('final')))
  enviarAValidacion(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EnviarValidacionDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.incidenciasService.enviarAValidacion(
      id,
      dto.comentario_cierre,
      file,
    );
  }
}

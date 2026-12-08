export class CreateIncidenciaDto {
  codigo_seguimiento?: string;
  categoria: string;
  sector: string;
  latitud: number | string;
  longitud: number | string;
  dentro_de_coquimbo?: boolean | string;
  descripcion: string;
  correo_ciudadano?: string;
  jurisdiccion_valida?: boolean | string;
  gravedad?: string;
  estado?: string;
  foto_inicial_url?: string;
  id_departamento?: number | string;
}

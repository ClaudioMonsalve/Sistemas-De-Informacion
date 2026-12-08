export class PertinenciaDto {
  aprobar: boolean;
}

export class CoordinacionDto {
  gravedad?: 'Crítica' | 'Rutina';
  accion?: 'espera' | 'asignar' | 'validar_cierre' | 'rechazar_cierre';
  id_cuadrilla?: number;
}

export class EnviarValidacionDto {
  comentario_cierre: string;
}

export class UpdateIncidenciaDto {
  jurisdiccion_valida?: boolean;
  gravedad?: string;
  estado?: string;
  id_cuadrilla?: number;
}

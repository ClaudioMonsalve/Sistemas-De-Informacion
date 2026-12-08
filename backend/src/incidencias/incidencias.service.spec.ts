import {
  CATEGORIA_A_CUADRILLA,
  IncidenciasService,
} from './incidencias.service';

describe('IncidenciasService (BPMN & Geofencing)', () => {
  const service = new IncidenciasService({} as any);

  describe('esDentroDeCoquimbo', () => {
    it('accepts Coquimbo Centro, Tierras Blancas, Peñuelas and Tongoy', () => {
      expect(service.esDentroDeCoquimbo(-29.9533, -71.3395)).toBe(true);
      expect(service.esDentroDeCoquimbo(-29.9681, -71.2829)).toBe(true);
      expect(service.esDentroDeCoquimbo(-29.932, -71.298)).toBe(true);
      expect(service.esDentroDeCoquimbo(-30.258, -71.49)).toBe(true);
    });

    it('rejects La Serena, El Milagro, Ovalle and Vicuña', () => {
      expect(service.esDentroDeCoquimbo(-29.9027, -71.2519)).toBe(false);
      expect(service.esDentroDeCoquimbo(-29.935, -71.238)).toBe(false);
      expect(service.esDentroDeCoquimbo(-30.59, -71.2)).toBe(false);
      expect(service.esDentroDeCoquimbo(-30.012, -70.98)).toBe(false);
    });
  });

  describe('Strict Category -> Crew Mapping', () => {
    it('maps each municipal category to its exact crew code', () => {
      expect(CATEGORIA_A_CUADRILLA['Aseo']).toBe('ASEO-01');
      expect(CATEGORIA_A_CUADRILLA['Alumbrado Público']).toBe('ALUM-01');
      expect(CATEGORIA_A_CUADRILLA['Parques y Jardines']).toBe('PARQ-01');
      expect(CATEGORIA_A_CUADRILLA['Operaciones']).toBe('OPER-02');
    });
  });
});

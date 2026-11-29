/**
 * @typedef {{
 *   fit: Record<string, string[]>,
 *   palette: Record<string, string[]>,
 *   fallbackSlot: Record<string, string>,
 *   lift: string[],
 * }} BenchCrosswalk
 */

const wheelFit = {
  neumatico: ['p-182'],
  rin: ['p-183'],
  eje: ['p-093'],
  separador_izquierdo: ['p-087'],
  separador_derecho: ['p-088'],
  seguro: ['p-347'],
  horquilla: ['p-291', 'p-292'],
};

const transmissionFit = {
  pinon: ['p-298'],
  corona: ['p-303'],
  cadena: ['p-172', 'p-173', 'p-174'],
  rueda_trasera: ['p-185'],
  rin_trasero: ['p-186'],
};

const suspensionFit = {
  pata_izquierda: ['p-291'],
  pata_derecha: ['p-292'],
};

/** @type {Record<'rueda' | 'transmision' | 'suspension', BenchCrosswalk>} */
export const BENCHES = {
  rueda: {
    fit: wheelFit,
    palette: { ...wheelFit, rin: [...wheelFit.rin, 'p-184'] },
    fallbackSlot: {},
    lift: ['p-087', 'p-088', 'p-093', 'p-182', 'p-183', 'p-184', 'p-291', 'p-292', 'p-347', 'p-348'],
  },
  transmision: {
    fit: transmissionFit,
    palette: { ...transmissionFit },
    fallbackSlot: { soporte: 'absDarkGrey' },
    lift: ['p-172', 'p-173', 'p-174', 'p-185', 'p-186', 'p-298', 'p-303'],
  },
  suspension: {
    fit: suspensionFit,
    palette: {
      ...suspensionFit,
      resorte_izquierdo: suspensionFit.pata_izquierda,
      resorte_derecho: suspensionFit.pata_derecha,
    },
    fallbackSlot: {},
    lift: ['p-291', 'p-292'],
  },
};

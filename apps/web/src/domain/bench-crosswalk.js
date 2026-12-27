/**
 * fit: hero parts each bench node lines up with. geometry: nodes that take their meshes from those
 * hero parts, because the kit's own shape was remodelled. attached: remodelled parts that travel with
 * a node and join its meshes. upright: the bench was modelled standing, while the hero leans on its
 * stand; parts taken from the hero are straightened about the first of them. palette: hero parts that colour the rest.
 * @typedef {{
 *   fit: Record<string, string[]>,
 *   geometry: string[],
 *   attached: Record<string, string[]>,
 *   upright: boolean,
 *   palette: Record<string, string[]>,
 *   fallbackSlot: Record<string, string>,
 *   lift: string[],
 * }} BenchCrosswalk
 */

const wheelFit = {
  neumatico: ['p-182'],
  rin: ['p-183', 'p-184', 'p-354', 'p-355'],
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
  rin_trasero: ['p-186', 'p-360'],
};

const suspensionFit = {
  pata_izquierda: ['p-291'],
  pata_derecha: ['p-292'],
};

/** @type {Record<'rueda' | 'transmision' | 'suspension', BenchCrosswalk>} */
export const BENCHES = {
  rueda: {
    fit: wheelFit,
    geometry: ['neumatico', 'rin'],
    // Calipers and brake hoses leave with the fork legs.
    attached: { horquilla: ['p-356', 'p-357', 'p-384', 'p-385'] },
    upright: true,
    palette: { ...wheelFit },
    fallbackSlot: {},
    lift: [
      'p-087',
      'p-088',
      'p-093',
      'p-182',
      'p-183',
      'p-184',
      'p-291',
      'p-292',
      'p-347',
      'p-348',
      'p-354',
      'p-355',
      'p-356',
      'p-357',
      'p-384',
      'p-385',
    ],
  },
  transmision: {
    fit: transmissionFit,
    geometry: ['rueda_trasera', 'rin_trasero'],
    attached: {},
    upright: false,
    palette: { ...transmissionFit },
    fallbackSlot: { soporte: 'absDarkGrey' },
    lift: ['p-172', 'p-173', 'p-174', 'p-185', 'p-186', 'p-298', 'p-303', 'p-360'],
  },
  suspension: {
    fit: suspensionFit,
    geometry: [],
    attached: {},
    upright: false,
    palette: {
      ...suspensionFit,
      resorte_izquierdo: suspensionFit.pata_izquierda,
      resorte_derecho: suspensionFit.pata_derecha,
    },
    fallbackSlot: {},
    lift: ['p-291', 'p-292'],
  },
};

/**
 * The hero parts each node of a built bench holds, which is what the app lines it up with.
 * @param {BenchCrosswalk} bench
 */
export const builtFit = ({ fit, attached }) =>
  Object.fromEntries(Object.entries(fit).map(([name, ids]) => [name, [...ids, ...(attached[name] ?? [])]]));

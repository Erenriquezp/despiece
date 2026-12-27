// Player-facing content per system for the story and Explore: tint colour, one sentence, mission.
// Colours are chosen to stay distinct from each other on the light studio backdrop; the dock always
// pairs them with names, so colour never carries meaning alone (design §8).

/** Reveal order in the story's "sistemas" beat: front to back, then the structure around them. */
export const SYSTEM_ORDER = Object.freeze([
  'rueda-delantera',
  'suspension-delantera',
  'direccion',
  'motor',
  'transmision',
  'rueda-trasera',
  'suspension-trasera',
  'escape',
  'chasis',
  'carroceria',
]);

/** @type {Readonly<Record<string, { color: string, summary: string, mission?: string }>>} */
export const SYSTEM_CONTENT = Object.freeze({
  'rueda-delantera': {
    color: '#2F6DB5',
    summary: 'Neumático, llanta y eje: la rueda que gira y que la horquilla dirige.',
    mission: '/taller/rueda',
  },
  'suspension-delantera': {
    color: '#E07B24',
    summary: 'Las barras de la horquilla y sus muelles absorben los golpes de la rueda delantera.',
    mission: '/taller/suspension',
  },
  direccion: {
    color: '#7E5BB5',
    summary: 'Manillar y tijas: giran la horquilla para dirigir la moto.',
  },
  motor: {
    color: '#C8372D',
    summary: 'Cilindros y engranajes del bloque central, el corazón de la maqueta.',
  },
  transmision: {
    color: '#3C9A4B',
    summary: 'Piñón, cadena y corona llevan el giro del motor hasta la rueda trasera.',
    mission: '/taller/transmision',
  },
  'rueda-trasera': {
    color: '#2BB8C4',
    summary: 'Recibe el giro de la cadena a través de la corona y empuja la moto.',
  },
  'suspension-trasera': {
    color: '#E3C93B',
    summary: 'El basculante y el amortiguador mantienen la rueda trasera pegada al suelo.',
  },
  escape: {
    color: '#8A5A44',
    summary: 'Silenciador y salida del escape, en la parte trasera de la moto.',
  },
  chasis: {
    mission: '/taller/ensamblaje',
    color: '#22305C',
    summary: 'Las vigas del bastidor sostienen y unen todos los demás sistemas.',
  },
  carroceria: {
    color: '#D0679F',
    summary: 'Carenados, depósito y colín: la piel que da forma a la moto.',
  },
});

/**
 * The pieces worth pointing at in each system: what the interface calls them and the catalog names
 * they cover. Most of the other parts are unnamed connectors, so there is no full list.
 * @type {Readonly<Record<string, readonly { label: string, names: readonly string[] }[]>>}
 */
export const SYSTEM_HIGHLIGHTS = Object.freeze({
  'rueda-delantera': [
    { label: 'Neumático', names: ['Neumático delantero'] },
    { label: 'Llanta', names: ['Llanta delantera'] },
    { label: 'Eje', names: ['Eje delantero'] },
    { label: 'Discos de freno', names: ['Disco de freno delantero izquierdo', 'Disco de freno delantero derecho'] },
  ],
  'suspension-delantera': [
    { label: 'Barras', names: ['Barra de horquilla izquierda', 'Barra de horquilla derecha'] },
    { label: 'Botellas', names: ['Botella de horquilla izquierda', 'Botella de horquilla derecha'] },
    { label: 'Pinzas de freno', names: ['Pinza de freno delantera izquierda', 'Pinza de freno delantera derecha'] },
    { label: 'Guardabarros', names: ['Guardabarros delantero'] },
  ],
  direccion: [
    { label: 'Manillar', names: ['Manillar', 'Eje del manillar'] },
    { label: 'Tijas', names: ['Tija de la dirección'] },
    { label: 'Cuadro', names: ['Cuadro de instrumentos', 'Pantalla del cuadro'] },
    { label: 'Faro', names: ['Faro', 'Carcasa del faro'] },
  ],
  motor: [
    { label: 'Cilindros', names: ['Cilindro'] },
    { label: 'Radiador', names: ['Radiador', 'Tapa del radiador izquierda', 'Tapa del radiador derecha'] },
    { label: 'Tapas laterales', names: ['Tapa lateral del motor izquierda', 'Tapa lateral del motor derecha'] },
    { label: 'Engranaje', names: ['Engranaje pequeño del motor'] },
  ],
  transmision: [
    { label: 'Piñón', names: ['Piñón'] },
    { label: 'Cadena', names: ['Cadena', 'Eslabón de la cadena'] },
    { label: 'Corona', names: ['Corona'] },
    { label: 'Engranajes', names: ['Tren de engranajes', 'Engranaje', 'Engranaje rojo'] },
  ],
  'rueda-trasera': [
    { label: 'Neumático', names: ['Neumático trasero'] },
    { label: 'Llanta', names: ['Llanta trasera'] },
    { label: 'Eje', names: ['Eje trasero'] },
    { label: 'Disco de freno', names: ['Disco de freno trasero'] },
  ],
  'suspension-trasera': [
    {
      label: 'Basculante',
      names: [
        'Basculante',
        'Extremo del basculante',
        'Brazos del basculante',
        'Brazo del basculante derecho',
        'Brazo del basculante izquierdo',
        'Refuerzo del basculante',
      ],
    },
    { label: 'Amortiguador', names: ['Amortiguador trasero'] },
    { label: 'Pinza de freno', names: ['Pinza de freno trasera'] },
    { label: 'Guardabarros', names: ['Guardabarros trasero'] },
  ],
  escape: [
    {
      label: 'Colectores',
      names: ['Colector de escape 1', 'Colector de escape 2', 'Colector de escape 3', 'Colector de escape 4'],
    },
    { label: 'Silenciador', names: ['Silenciador', 'Silenciador inferior', 'Tapa del silenciador'] },
    { label: 'Salida', names: ['Salida del escape', 'Remate del escape'] },
    { label: 'Soportes', names: ['Soporte del escape'] },
  ],
  chasis: [
    { label: 'Bastidor', names: ['Bastidor principal', 'Bastidor trasero', 'Viga curva del bastidor'] },
    { label: 'Subchasis', names: ['Subchasis trasero'] },
    { label: 'Estriberas', names: ['Estribera izquierda', 'Estribera derecha'] },
    { label: 'Piloto trasero', names: ['Piloto trasero'] },
  ],
  carroceria: [
    {
      label: 'Depósito',
      names: [
        'Depósito, panel derecho',
        'Depósito, panel izquierdo',
        'Depósito, panel trasero derecho',
        'Depósito, panel trasero izquierdo',
        'Tapa superior del depósito',
        'Tapón del depósito',
      ],
    },
    {
      label: 'Carenados',
      names: [
        'Carenado lateral izquierdo',
        'Carenado lateral derecho',
        'Carenado delantero izquierdo',
        'Carenado delantero derecho',
      ],
    },
    { label: 'Cúpula', names: ['Cúpula', 'Marco de la cúpula'] },
    { label: 'Asientos', names: ['Asiento del piloto', 'Asiento del acompañante'] },
  ],
});

/**
 * Part indices of each highlight of a system.
 * @param {{ parts: { index: number, name: string, system: string }[] }} catalog
 * @param {string} system
 */
export function highlightsOf(catalog, system) {
  return SYSTEM_HIGHLIGHTS[system].map(({ label, names }) => ({
    label,
    parts: catalog.parts.filter(part => part.system === system && names.includes(part.name)).map(part => part.index),
  }));
}

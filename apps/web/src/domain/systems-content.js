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
    color: '#5E6670',
    summary: 'Las vigas del bastidor sostienen y unen todos los demás sistemas.',
  },
  carroceria: {
    color: '#D0679F',
    summary: 'Carenados, depósito y colín: la piel que da forma a la moto.',
  },
});

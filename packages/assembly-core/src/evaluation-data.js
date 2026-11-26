/** @typedef {import('./storage-port.js').StoragePort} StoragePort */
export const questions = [
  {
    system: 'wheel',
    title: 'Identifica el soporte',
    type: 'mesh',
    answer: 'horquilla',
    prompt: 'Selecciona en el modelo el conjunto que recibe el eje delantero.',
    choices: [
      ['rin', 'Rin'],
      ['horquilla', 'Horquilla'],
      ['eje', 'Eje'],
    ],
    explanation: 'La horquilla sostiene el eje delantero a ambos lados de la rueda.',
  },
  {
    system: 'drive',
    title: 'Sigue la transmisión',
    type: 'mesh',
    answer: 'pinon',
    prompt: 'Selecciona el engranaje de entrada que acciona la cadena.',
    choices: [
      ['corona', 'Corona'],
      ['cadena', 'Cadena'],
      ['pinon', 'Piñón'],
    ],
    explanation: 'El piñón mueve la cadena, que lleva el giro a la corona de la rueda trasera.',
  },
  {
    system: 'suspension',
    title: 'Observa la compresión',
    type: 'text',
    answer: 'length',
    prompt: 'Durante la prueba, ¿qué cambia cuando se comprime un resorte?',
    choices: [
      ['axis', 'El eje de giro de la rueda'],
      ['length', 'La longitud del resorte'],
      ['side', 'El lado de la horquilla'],
    ],
    explanation: 'El resorte se acorta a lo largo de su eje y recupera su longitud al liberarlo.',
  },
  {
    system: 'wheel',
    title: 'Ordena el montaje',
    type: 'text',
    answer: 'rim',
    prompt: 'Con el neumático separado, ¿qué colocas antes de insertar el eje?',
    choices: [
      ['lock', 'El seguro exterior'],
      ['fork', 'La horquilla completa'],
      ['rim', 'El rin'],
    ],
    explanation: 'Primero va el rin dentro del neumático. Después se inserta el eje en el centro del rin.',
  },
  {
    system: 'drive',
    title: 'Localiza el engranaje de salida',
    type: 'mesh',
    answer: 'corona',
    prompt: 'Selecciona el engranaje que recibe el giro junto a la rueda trasera.',
    choices: [
      ['corona', 'Corona'],
      ['pinon', 'Piñón'],
      ['cadena', 'Cadena'],
    ],
    explanation: 'La corona recibe el movimiento de la cadena y gira junto con la rueda trasera.',
  },
  {
    system: 'suspension',
    title: 'Reconoce la parte elástica',
    type: 'mesh',
    answer: 'resorte_izquierdo',
    alsoAccept: 'resorte_derecho',
    prompt: 'Selecciona cualquiera de las dos piezas que se acortan al comprimirse.',
    choices: [
      ['pata_izquierda', 'Una pata de la horquilla'],
      ['resorte_izquierdo', 'Un resorte'],
    ],
    explanation: 'Los dos resortes pueden comprimirse. En el banco de práctica las patas permanecen fijas.',
  },
];

/**
 * @param {(typeof questions)[number]} question
 * @param {string | null | undefined} selection
 */
export function correctAnswer(question, selection) {
  return question.answer === selection || (question.alsoAccept !== undefined && question.alsoAccept === selection);
}

const key = 'taller-moto:evaluacion:mejor:v1';
/** @type {(value: unknown) => value is number} */
export const validEvaluationScore = value =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= questions.length;

/** @param {StoragePort} storage */
export function evaluationBest(storage) {
  try {
    const value = Number(storage.getItem(key));
    if (validEvaluationScore(value)) return value;
  } catch {
    // The evaluation is playable without storage.
  }
  return 0;
}

/**
 * @param {StoragePort} storage
 * @param {number} score
 */
export function saveEvaluationBest(storage, score) {
  try {
    if (validEvaluationScore(score) && score > evaluationBest(storage)) storage.setItem(key, String(score));
  } catch {
    // The result remains available on the current screen.
  }
}

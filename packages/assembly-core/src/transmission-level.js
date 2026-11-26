export const transmissionSteps = [
  {
    id: 'pinon',
    name: 'Piñón',
    title: 'Coloca el piñón',
    detail: 'Es el engranaje pequeño que transmite el movimiento a la cadena.',
    offset: [-0.77, 0.32, 0.28],
  },
  {
    id: 'corona',
    name: 'Corona',
    title: 'Coloca la corona',
    detail: 'El engranaje grande va junto al centro de la rueda trasera.',
    offset: [0.72, 0.42, 0.38],
  },
  {
    id: 'cadena',
    name: 'Cadena',
    title: 'Coloca la cadena',
    detail: 'La cadena rodea ambos engranajes y transmite el movimiento a la rueda.',
    offset: [0, 0.88, 0.3],
  },
];

/**
 * @param {number} step
 * @param {string | null} selected
 */
export function checkPlacement(step, selected) {
  const current = transmissionSteps[step];
  if (!current || !selected) return step;
  return selected === current.id ? step + 1 : step;
}

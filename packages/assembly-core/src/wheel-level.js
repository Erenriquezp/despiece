/** @type {{id: keyof typeof removalSteps, title: string, detail: string, offset: number[]}[]} */
export const stages = [
  {
    id: 'rin',
    title: 'Encaja el rin',
    detail: 'Desliza el rin hasta el centro del neumático.',
    offset: [-1.05, 0.13, 0.05],
  },
  { id: 'eje', title: 'Inserta el eje', detail: 'Lleva el eje al centro de la rueda.', offset: [-0.45, -0.5, 0.55] },
  {
    id: 'separador_izquierdo',
    title: 'Coloca el primer separador',
    detail: 'Desliza el separador hasta su lado del eje.',
    offset: [-0.35, 0.35, 0.45],
  },
  {
    id: 'separador_derecho',
    title: 'Coloca el segundo separador',
    detail: 'Completa el otro extremo del eje.',
    offset: [0.36, 0.44, -0.4],
  },
  {
    id: 'rueda',
    title: 'Acopla la rueda',
    detail: 'Mueve el conjunto de rueda y eje hasta la horquilla.',
    offset: [-0.95, 0, 0],
  },
  {
    id: 'seguro',
    title: 'Coloca el seguro',
    detail: 'Cierra el montaje en el extremo exterior del eje.',
    offset: [0.45, -0.34, 0.5],
  },
];

export const wheelParts = ['neumatico', ...stages.slice(0, 4).map(step => step.id)];
export const snapThreshold = 0.88;

const removalSteps = {
  seguro: ['Retira el seguro', 'Desliza el seguro hacia fuera del eje.'],
  rueda: ['Separa la rueda', 'Retira la rueda y el eje de la horquilla como un conjunto.'],
  separador_derecho: ['Retira el separador derecho', 'Desliza el separador fuera del eje.'],
  separador_izquierdo: ['Retira el separador izquierdo', 'Separa la pieza del otro extremo del eje.'],
  eje: ['Extrae el eje', 'Saca el eje del centro del rin.'],
  rin: ['Separa el rin', 'Retira el rin del neumático.'],
};

export const removalStages = stages
  .slice()
  .reverse()
  .map(({ id, offset }) => {
    const [title, detail] = removalSteps[id];
    return { id, title, detail, offset: offset.map(value => -value) };
  });

// The same pose function drives both directions, including the wheel as a group.
/**
 * @param {string} id
 * @param {number} assemblyProgress
 */
export function partOffset(id, assemblyProgress) {
  const wheelTravel = Math.max(0, Math.min(1, assemblyProgress - 4));
  const wheelShift = wheelParts.includes(id) ? -0.95 * (1 - wheelTravel) : 0;
  const index = stages.findIndex(stage => stage.id === id);
  if (index === -1) return [wheelShift, 0, 0];
  const remaining = Math.max(0, Math.min(1, index + 1 - assemblyProgress));
  const [x, y, z] = stages[index].offset;
  return [x * remaining + wheelShift, y * remaining, z * remaining];
}

export const partNames = {
  neumatico: 'Neumático',
  rin: 'Rin',
  eje: 'Eje',
  separador_izquierdo: 'Separador izquierdo',
  separador_derecho: 'Separador derecho',
  horquilla: 'Horquilla',
  seguro: 'Seguro exterior',
};

export const partFunctions = {
  neumatico: 'Recubre el rin y forma la superficie de contacto con el suelo.',
  rin: 'Sostiene el neumático y conecta su perímetro con el centro de la rueda.',
  eje: 'Pasa por el centro del rin y define el eje de giro de la rueda.',
  separador_izquierdo: 'Mantiene la distancia entre el rin y la horquilla en este lado del eje.',
  separador_derecho: 'Mantiene la distancia entre el rin y la horquilla en el lado opuesto.',
  horquilla: 'Sostiene el eje. Sus dos patas incorporan la suspensión delantera.',
  seguro: 'Se coloca en el extremo exterior para retener el conjunto en el eje.',
};

// Distances are in viewer units. The stack separates along the GLB's Z axis.
export const explodedOffsets = {
  neumatico: [0, 0, -0.74],
  rin: [0, 0, -0.34],
  eje: [0, 0, 0.18],
  separador_derecho: [0, 0, -0.13],
  separador_izquierdo: [0, 0, 0.47],
  horquilla: [0.53, 0.22, 0],
  seguro: [0, 0, 0.74],
};

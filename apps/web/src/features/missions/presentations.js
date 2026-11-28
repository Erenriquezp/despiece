// How each mission is shown in the shell (missions design §5). A mission without an entry here
// still lives on its legacy page; the act sends the visitor there.
import { stages } from '@taller-moto/assembly-core';

export const MISSION_PRESENTATIONS = Object.freeze({
  rueda: Object.freeze({
    asset: new URL('../../../assets/runtime/bench-rueda.glb', import.meta.url).href,
    poster: new URL('../../../assets/runtime/rueda_delantera.png', import.meta.url).href,
    system: 'rueda-delantera',
    reward: 'spin',
    chips: Object.freeze({
      rin: 'Rin',
      eje: 'Eje',
      separador_izquierdo: 'Separador izq.',
      separador_derecho: 'Separador der.',
      rueda: 'Rueda',
      seguro: 'Seguro',
    }),
    details: Object.freeze(Object.fromEntries(stages.map(stage => [stage.id, stage.detail]))),
    next: '/transmision.html',
  }),
});

/** Missions that still have only their legacy page. */
export const LEGACY_MISSION_PAGES = Object.freeze({
  transmision: '/transmision.html',
  suspension: '/suspension.html',
});

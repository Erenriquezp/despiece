// How each mission is shown in the shell (missions design §5): its bench, the systems kept lit
// during the hand-over, the HUD's labels, the reward and where «Siguiente misión» goes.
import { stages, transmissionSteps } from '@taller-moto/assembly-core';

const runtime = file => new URL(`../../../assets/runtime/${file}`, import.meta.url).href;

export const MISSION_PRESENTATIONS = Object.freeze({
  rueda: Object.freeze({
    asset: runtime('bench-rueda.glb'),
    poster: runtime('rueda_delantera.png'),
    system: 'rueda-delantera',
    lit: Object.freeze(['rueda-delantera', 'suspension-delantera', 'direccion']),
    reward: 'spin',
    doneTitle: '¡Rueda delantera montada!',
    chips: Object.freeze({
      rin: 'Rin',
      eje: 'Eje',
      separador_izquierdo: 'Separador izq.',
      separador_derecho: 'Separador der.',
      rueda: 'Rueda',
      seguro: 'Seguro',
    }),
    details: Object.freeze(Object.fromEntries(stages.map(stage => [stage.id, stage.detail]))),
    next: '/taller/transmision',
  }),
  transmision: Object.freeze({
    asset: runtime('bench-transmision.glb'),
    poster: runtime('transmision.png'),
    system: 'transmision',
    lit: Object.freeze(['transmision', 'rueda-trasera', 'suspension-trasera']),
    reward: 'drive',
    doneTitle: '¡Transmisión montada!',
    chips: Object.freeze({ pinon: 'Piñón', corona: 'Corona', cadena: 'Cadena' }),
    details: Object.freeze(Object.fromEntries(transmissionSteps.map(step => [step.id, step.detail]))),
    next: '/taller/suspension',
  }),
  suspension: Object.freeze({
    asset: runtime('bench-suspension.glb'),
    poster: runtime('suspension.png'),
    system: 'suspension-delantera',
    lit: Object.freeze(['suspension-delantera', 'rueda-delantera', 'direccion']),
    reward: 'compression',
    doneTitle: '¡Suspensión montada!',
    chips: Object.freeze({ resorte_izquierdo: 'Resorte izq.', resorte_derecho: 'Resorte der.' }),
    details: Object.freeze({
      resorte_izquierdo: 'El resorte amortigua los golpes de la rueda dentro de la pata izquierda de la horquilla.',
      resorte_derecho: 'Su gemelo va en la pata derecha: los dos trabajan a la vez.',
    }),
    targets: Object.freeze({
      pata_izquierda: 'Colocar en pata izquierda',
      pata_derecha: 'Colocar en pata derecha',
    }),
    next: '/taller',
  }),
});

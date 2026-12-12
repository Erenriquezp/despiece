// How each mission is shown in the shell (missions design §5–6): what moves on stage (a bench, with the
// systems kept lit during the hand-over, or the hero itself), the HUD's labels, the reward and where
// «Siguiente misión» goes.
import { stages, transmissionSteps } from '@taller-moto/assembly-core';

export const MISSION_PRESENTATIONS = Object.freeze({
  rueda: Object.freeze({
    subject: 'bench',
    asset: new URL('../../../assets/runtime/bench-rueda.glb', import.meta.url).href,
    poster: new URL('../../../assets/runtime/rueda_delantera.png', import.meta.url).href,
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
    subject: 'bench',
    asset: new URL('../../../assets/runtime/bench-transmision.glb', import.meta.url).href,
    poster: new URL('../../../assets/runtime/transmision.png', import.meta.url).href,
    system: 'transmision',
    lit: Object.freeze(['transmision', 'rueda-trasera', 'suspension-trasera']),
    reward: 'drive',
    doneTitle: '¡Transmisión montada!',
    chips: Object.freeze({ pinon: 'Piñón', corona: 'Corona', cadena: 'Cadena' }),
    details: Object.freeze(Object.fromEntries(transmissionSteps.map(step => [step.id, step.detail]))),
    next: '/taller/suspension',
  }),
  suspension: Object.freeze({
    subject: 'bench',
    asset: new URL('../../../assets/runtime/bench-suspension.glb', import.meta.url).href,
    poster: new URL('../../../assets/runtime/suspension.png', import.meta.url).href,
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
    next: '/taller/ensamblaje',
  }),
  ensamblaje: Object.freeze({
    subject: 'hero',
    poster: new URL('../../../assets/runtime/hero-poster-landscape.webp', import.meta.url).href,
    posterAlt: 'La moto terminada',
    loading: 'Cargando la moto…',
    reward: null,
    doneTitle: '¡Moto terminada!',
    chips: Object.freeze({
      direccion: 'Dirección',
      rueda: 'R. delantera',
      motor: 'Motor',
      trasera: 'R. trasera',
      transmision: 'Transmisión',
      escape: 'Escape',
      carroceria: 'Carrocería',
    }),
    details: Object.freeze({
      direccion: 'La horquilla, el manillar y el frontal entran juntos por delante.',
      rueda: 'Encaja entre las barras de la horquilla.',
      motor: 'El bloque central entra por el lateral del bastidor.',
      trasera: 'El basculante une la rueda trasera al chasis.',
      transmision: 'La cadena enlaza el piñón del motor con la corona trasera.',
      escape: 'El silenciador se fija atrás, junto al motor.',
      carroceria: 'Depósito y carenados: la piel que cierra la moto.',
    }),
    next: '/taller',
  }),
});

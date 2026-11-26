import { transmissionSteps } from '@taller-moto/assembly-core';

const cases = [
  {
    missing: 'cadena',
    symptom: 'El piñón y la corona están instalados, pero el giro no llega de uno al otro.',
    reason: 'La cadena enlaza los dos engranajes y transmite el movimiento.',
  },
  {
    missing: 'corona',
    symptom: 'La rueda está en su sitio, pero falta el engranaje que recibe el movimiento en el eje trasero.',
    reason: 'La corona recibe el movimiento de la cadena y lo transmite a la rueda.',
  },
  {
    missing: 'pinon',
    symptom:
      'La rueda y su engranaje están instalados, pero en el extremo motriz falta la pieza que movería la cadena.',
    reason: 'El piñón es el engranaje de entrada que acciona la cadena.',
  },
];

export function setupDiagnosis({ onMissing, onRepair, onExit }) {
  const get = id => document.getElementById(id);
  const panel = get('diagnosis');
  const counter = get('diagnosis-count');
  const title = get('diagnosis-title');
  const symptom = get('diagnosis-symptom');
  const feedback = get('diagnosis-feedback');
  const choices = get('diagnosis-choices');
  const inspection = get('diagnosis-inspect');
  const next = get('diagnosis-next');
  let index = 0;
  let phase = 'question';
  let firstTry = true;
  let score = 0;

  function showCase() {
    const fault = cases[index];
    phase = 'question';
    firstTry = true;
    counter.textContent = `Caso ${index + 1} de ${cases.length}`;
    title.textContent = '¿Qué pieza falta?';
    symptom.textContent = fault.symptom;
    feedback.textContent = '';
    delete feedback.dataset.result;
    next.hidden = true;
    inspection.hidden = true;
    choices.replaceChildren();
    for (const part of transmissionSteps) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = part.name;
      button.addEventListener('click', () => {
        if (phase !== 'question') return;
        if (part.id !== fault.missing) {
          firstTry = false;
          button.disabled = true;
          feedback.textContent = 'Esa pieza está instalada. Revisa el conjunto y elige otra.';
          feedback.dataset.result = 'review';
          [...choices.children].find(option => !option.disabled)?.focus();
          return;
        }
        if (firstTry) score++;
        phase = 'repair';
        choices.replaceChildren();
        title.textContent = `Falta: ${part.name}`;
        feedback.textContent = fault.reason;
        feedback.dataset.result = 'correct';
        next.textContent = 'Instalar pieza';
        next.hidden = false;
        next.focus();
      });
      choices.append(button);
    }
    onMissing(fault.missing);
    title.focus();
  }

  function start() {
    panel.hidden = false;
    index = 0;
    score = 0;
    showCase();
  }

  next.addEventListener('click', () => {
    if (phase === 'repair') {
      onRepair();
      phase = 'verified';
      title.textContent = 'Pieza instalada';
      feedback.textContent = 'Puedes probar el giro del conjunto reparado o seguir con el diagnóstico.';
      inspection.hidden = false;
      next.textContent = index + 1 === cases.length ? 'Ver resultado' : 'Siguiente caso';
      return;
    }
    if (phase === 'result') {
      start();
      return;
    }
    if (phase !== 'verified') return;
    if (++index < cases.length) {
      showCase();
      return;
    }
    phase = 'result';
    counter.textContent = 'Diagnóstico terminado';
    title.textContent = `${score} de ${cases.length} al primer intento`;
    symptom.textContent = '';
    feedback.textContent = 'Completaste las tres reparaciones.';
    next.textContent = 'Repetir diagnóstico';
    title.focus();
  });
  get('diagnosis-exit').addEventListener('click', onExit);
  return {
    start,
    close: () => {
      panel.hidden = true;
    },
  };
}

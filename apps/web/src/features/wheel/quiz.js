import { partNames } from '@taller-moto/assembly-core';

const types = ['neumatico', 'rin', 'eje', 'horquilla', 'seguro', 'separador'];
const names = { ...partNames, separador: 'Separador' };

function shuffled(values, random) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function makeQuestions(random = Math.random) {
  return shuffled(types, random).map(answer => {
    const alternatives = shuffled(
      types.filter(type => type !== answer),
      random,
    ).slice(0, 2);
    const part = answer === 'separador' ? (random() < 0.5 ? 'separador_izquierdo' : 'separador_derecho') : answer;
    return { part, answer, choices: shuffled([answer, ...alternatives], random) };
  });
}

export function setupQuiz({ onPart, onExit, functions }) {
  const panel = document.getElementById('quiz');
  const heading = document.getElementById('quiz-title');
  const round = document.getElementById('quiz-round');
  const choices = document.getElementById('quiz-choices');
  const feedback = document.getElementById('quiz-feedback');
  const next = document.getElementById('quiz-next');
  let questions = [];
  let index = 0;
  let score = 0;
  let answered = false;

  function showQuestion() {
    const question = questions[index];
    answered = false;
    choices.replaceChildren();
    feedback.textContent = '';
    delete feedback.dataset.result;
    next.hidden = true;
    round.textContent = `Pregunta ${index + 1} de ${questions.length}`;
    heading.textContent = '¿Qué pieza es?';
    for (const choice of question.choices) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = names[choice];
      button.addEventListener('click', () => {
        if (answered) return;
        answered = true;
        const correct = choice === question.answer;
        if (correct) score++;
        for (const option of choices.children) option.disabled = true;
        feedback.textContent = `${correct ? 'Correcto.' : 'Respuesta correcta:'} ${names[question.answer]}. ${functions[question.part]}`;
        feedback.dataset.result = correct ? 'correct' : 'review';
        next.textContent = index + 1 === questions.length ? 'Ver resultado' : 'Siguiente pieza';
        next.hidden = false;
        next.focus();
      });
      choices.append(button);
    }
    onPart(question.part);
    heading.focus();
  }

  function start() {
    questions = makeQuestions();
    index = 0;
    score = 0;
    panel.hidden = false;
    showQuestion();
  }

  next.addEventListener('click', () => {
    if (index === questions.length) {
      start();
    } else if (!answered) {
      return;
    } else if (++index < questions.length) {
      showQuestion();
    } else {
      choices.replaceChildren();
      round.textContent = 'Práctica terminada';
      heading.textContent = `${score} de ${questions.length} aciertos`;
      feedback.textContent = '';
      delete feedback.dataset.result;
      next.textContent = 'Repetir práctica';
      onPart(null);
      heading.focus();
    }
  });
  document.getElementById('quiz-exit').addEventListener('click', onExit);
  return {
    start,
    close: () => {
      panel.hidden = true;
    },
  };
}

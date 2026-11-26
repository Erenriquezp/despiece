import { correctAnswer, evaluationBest, questions, saveEvaluationBest } from '@taller-moto/assembly-core';
import { browserStorage } from '../storage.js';
import { createEvaluationView } from '../features/evaluation/evaluation-view.js';

const ui = Object.fromEntries(
  [
    'scene',
    'system-name',
    'camera',
    'count',
    'progress',
    'question-title',
    'question-prompt',
    'answers',
    'evaluation-feedback',
    'review',
    'next',
  ].map(id => [id, document.getElementById(id)]),
);
let index = 0;
let results = [];
let best = evaluationBest(browserStorage);
let showingResult = false;
let viewer;
try {
  viewer = createEvaluationView(ui.scene, id => {
    if (!showingResult && questions[index]?.type === 'mesh') answer(id);
  });
  ui.camera.addEventListener('click', viewer.center);
} catch (error) {
  console.warn('Visor de evaluación no disponible', error);
}

function setModelLabel(text) {
  ui['system-name'].lastChild.textContent = ` ${text}`;
}

function reveal(question) {
  if (question.type === 'mesh' && results[index]) {
    viewer?.reveal([question.answer, question.alsoAccept].filter(Boolean));
  }
}

function showQuestion() {
  const question = questions[index];
  const asking = index;
  ui.count.textContent = `${index + 1} / ${questions.length}`;
  ui.progress.value = results.length;
  ui['question-title'].textContent = question.title;
  ui['question-prompt'].textContent = question.prompt;
  ui['evaluation-feedback'].textContent = '';
  delete ui['evaluation-feedback'].dataset.result;
  ui.review.hidden = true;
  ui.next.hidden = true;
  ui.answers.hidden = false;
  ui.answers.replaceChildren();
  for (const [id, label] of question.choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => answer(id));
    ui.answers.append(button);
  }
  ui['question-title'].focus();
  ui.camera.disabled = true;
  setModelLabel(viewer ? 'CARGANDO MODELO' : 'RESPONDE DESDE EL PANEL');
  viewer
    ?.show(question.system)
    .then(name => {
      if (asking !== index || showingResult || !name) return;
      setModelLabel(name);
      ui.camera.disabled = false;
      reveal(question);
    })
    .catch(error => {
      console.warn(error);
      if (asking === index && !showingResult) setModelLabel('RESPONDE DESDE EL PANEL');
    });
}

function answer(selection) {
  if (showingResult || results[index]) return;
  const question = questions[index];
  const correct = correctAnswer(question, selection);
  results.push({ correct });
  for (const button of ui.answers.children) button.disabled = true;
  reveal(question);
  ui.progress.value = results.length;
  ui['evaluation-feedback'].textContent = `${correct ? 'Correcto.' : 'Revisa la respuesta.'} ${question.explanation}`;
  ui['evaluation-feedback'].dataset.result = correct ? 'correct' : 'review';
  ui.next.textContent = index + 1 === questions.length ? 'Ver resultado' : 'Siguiente pregunta';
  ui.next.hidden = false;
  ui.next.focus();
}

function showResult() {
  showingResult = true;
  const score = results.filter(result => result.correct).length;
  best = Math.max(best, score);
  saveEvaluationBest(browserStorage, score);
  ui['question-title'].textContent = `${score} de ${questions.length} aciertos`;
  ui['question-prompt'].textContent = `Mejor resultado: ${best}/${questions.length}.`;
  ui['evaluation-feedback'].textContent = '';
  delete ui['evaluation-feedback'].dataset.result;
  ui.answers.hidden = true;
  ui.review.replaceChildren();
  questions.forEach((question, i) => {
    const row = document.createElement('li');
    const mark = document.createElement('span');
    mark.textContent = results[i].correct ? '✓' : '–';
    row.append(mark, `${question.title} · ${results[i].correct ? 'Correcta' : 'Por repasar'}`);
    ui.review.append(row);
  });
  ui.review.hidden = false;
  ui.next.textContent = 'Repetir evaluación';
  ui['question-title'].focus();
}

ui.next.addEventListener('click', () => {
  if (showingResult) {
    index = 0;
    results = [];
    showingResult = false;
    showQuestion();
  } else if (results[index]) {
    if (index + 1 === questions.length) showResult();
    else {
      index++;
      showQuestion();
    }
  }
});
showQuestion();

import wheel from '../../assets/runtime/rueda_delantera.png?url';
import drive from '../../assets/runtime/transmision.png?url';
import suspension from '../../assets/runtime/suspension.png?url';
import studio from '../../assets/runtime/moto_estudio.webp?url';
import {
  springCount,
  evaluationBest,
  questions,
  workshopState,
  applyBackup,
  backupMaxBytes,
  createBackup,
  mergeBackup,
  parseBackup,
} from '@taller-moto/assembly-core';
import { browserStorage } from '../storage.js';

const images = { wheel, drive, suspension };
document.getElementById('studio-photo').src = studio;
for (const img of document.querySelectorAll('img[data-image]')) img.src = images[img.dataset.image];

function render() {
  const best = evaluationBest(browserStorage);
  const evaluation = document.getElementById('best-evaluation');
  evaluation.hidden = best === 0;
  evaluation.textContent = `Mejor resultado: ${best}/${questions.length}`;
  const { levels, resume, finished } = workshopState(browserStorage);
  document.getElementById('workshop-progress').textContent = `${finished} de ${levels.length} niveles completados`;
  const resumeLink = document.getElementById('resume');
  const resumeContext = document.getElementById('resume-context');
  resumeLink.href = resume.href;
  resumeLink.textContent = `${resume.step === 0 ? 'Abrir' : resume.step < resume.total ? 'Retomar' : 'Volver a'} ${resume.name} →`;
  resumeContext.hidden = resume.step <= 0 || resume.step >= resume.total;
  resumeContext.textContent = `${resume.step} de ${resume.total} pasos completados`;
  for (const level of levels) {
    const article = document.querySelector(`[data-level="${level.id}"]`);
    const status = level.completed ? 'Nivel completado' : level.step ? 'En curso' : 'Por empezar';
    const mode = level.challenge ? 'Reto' : 'Guiado';
    const stage = article.querySelector('.level-state');
    stage.textContent = `${status} · ${level.id === 'suspension' ? 'Resortes' : mode} ${level.step}/${level.total}`;
    stage.dataset.completed = String(level.completed);
    article.querySelector('progress').value = level.step;
    const record = article.querySelector('.level-record');
    record.hidden = !level.record;
    if (level.record)
      record.textContent = `Récord · ${level.record.attempts} intentos · ${level.record.assists} ayudas`;
    const modes = article.querySelector('.level-modes');
    if (modes)
      modes.textContent = `Guiado ${level.guidedStep}/${level.total} · Reto ${level.challengeStep}/${level.total}`;
    const action = article.querySelector('a');
    action.textContent = level.step > 0 && level.step < level.total ? 'Retomar nivel →' : 'Abrir nivel →';
    action.setAttribute(
      'aria-label',
      `${level.step > 0 && level.step < level.total ? 'Retomar' : 'Abrir'} ${level.name}`,
    );
  }
}

render();
window.addEventListener('pageshow', render);
window.addEventListener('storage', render);

const status = document.getElementById('backup-status');
const picker = document.getElementById('backup-file');
const pickButton = document.getElementById('pick-backup');
const dialog = document.getElementById('backup-dialog');
const preview = document.getElementById('backup-preview');
let imported = null;

document.getElementById('export-backup').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(createBackup(browserStorage), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'taller-moto-respaldo.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status.textContent = 'Respaldo preparado para descargar.';
});

pickButton.addEventListener('click', () => picker.click());
picker.addEventListener('change', async () => {
  const file = picker.files[0];
  picker.value = '';
  if (!file) return;
  pickButton.disabled = true;
  imported = null;
  status.textContent = '';
  try {
    if (file.size > backupMaxBytes) throw new Error('El archivo es demasiado grande para un respaldo de Taller Moto.');
    imported = parseBackup(await file.text());
    const merged = mergeBackup(createBackup(browserStorage), imported);
    preview.replaceChildren();
    for (const level of workshopState(browserStorage).levels) {
      const entry = merged[level.id];
      const result = document.createElement('li');
      let progress = `${entry.progress?.step ?? 0}/${level.total} pasos`;
      if (level.id === 'transmision')
        progress = `Guiado ${entry.guided}/${level.total} · Reto ${entry.challenge.step}/${level.total}`;
      if (level.id === 'suspension') progress = `${springCount(entry.mounted)}/${level.total} resortes`;
      const record = entry.record ? ` · Récord: ${entry.record.attempts} intentos, ${entry.record.assists} ayudas` : '';
      result.textContent = `${level.name} · ${progress}${record}`;
      preview.append(result);
    }
    const evaluation = document.createElement('li');
    evaluation.textContent = `Evaluación · Mejor resultado: ${merged.evaluation}/${questions.length}`;
    preview.append(evaluation);
    dialog.returnValue = 'cancel';
    dialog.showModal();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    pickButton.disabled = false;
  }
});

dialog.addEventListener('close', () => {
  if (dialog.returnValue === 'apply' && imported) {
    try {
      if (!applyBackup(browserStorage, imported))
        throw new Error('El navegador no guardó todos los cambios. Puedes volver a intentar la importación.');
      status.textContent = 'Respaldo aplicado.';
    } catch (error) {
      status.textContent = error.message;
    }
    render();
  }
  imported = null;
  pickButton.focus();
});

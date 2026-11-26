import { stages } from './wheel-level.js';
import { isCompleted, loadProgress } from './wheel-progress.js';
import { readRecord } from './records.js';
import { transmissionSteps } from './transmission-level.js';
import { preferredChallenge, restoreChallenge, restoreStep } from './transmission-progress.js';
import { loadSuspension, springCount, springs } from './suspension-level.js';

const recentKey = 'taller-moto:ultimo-nivel:v1';
const levels = [
  { id: 'montaje', suffix: '', href: './', name: 'Montar', total: stages.length },
  { id: 'desmontaje', suffix: ':desmontaje', href: './?nivel=desmontaje', name: 'Desmontar', total: stages.length },
  { id: 'transmision', suffix: ':transmision', href: './transmision.html', name: 'Transmisión', total: transmissionSteps.length },
  { id: 'suspension', suffix: ':suspension', href: './suspension.html', name: 'Suspensión', total: springs.length },
];

/** @param {string} id */
export function rememberLevel(id) {
  if (!levels.some(level => level.id === id)) return;
  try {
    localStorage.setItem(recentKey, id);
  } catch {
    // The workshop can still link to every level.
  }
}

export function workshopState() {
  let recent;
  try {
    recent = localStorage.getItem(recentKey);
  } catch {
    recent = null;
  }
  const entries = levels.map(level => {
    const { suffix, total, id } = level;
    if (id === 'suspension') {
      const step = springCount(loadSuspension());
      return { ...level, step, record: null, completed: step === total || isCompleted(suffix) };
    }
    const record = readRecord(suffix);
    const transmission = id === 'transmision';
    const saved = transmission ? null : loadProgress(suffix);
    const challenge = transmission ? preferredChallenge() : Boolean(saved?.challenge);
    const guidedStep = transmission ? restoreStep() : null;
    const challengeStep = transmission ? restoreChallenge().step : null;
    const step = transmission ? (challenge ? challengeStep : guidedStep) : (saved?.step ?? 0);
    const completed = isCompleted(suffix) || Boolean(record) || step === total
      || guidedStep === total || challengeStep === total;
    return { ...level, record, challenge, step, completed, guidedStep, challengeStep };
  });
  const resume = entries.find(level => level.id === recent)
    ?? entries.find(level => level.step !== null && level.step > 0 && level.step < level.total)
    ?? entries.find(level => !level.completed)
    ?? entries[0];
  return { levels: entries, resume, finished: entries.filter(level => level.completed).length };
}

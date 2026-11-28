// The workshop hub at /taller (owner's option A): a card per mission, the showroom below, and the
// progress backup. Missions not yet in the shell open their legacy page.
import {
  MISSIONS,
  applyBackup,
  backupMaxBytes,
  createBackup,
  mergeBackup,
  missionSummary,
  parseBackup,
} from '@taller-moto/assembly-core';
import { formatDuration } from '../experience/format.js';
import { LEGACY_MISSION_PAGES, MISSION_PRESENTATIONS } from './presentations.js';

const CARDS = [
  { id: 'rueda', name: 'Rueda delantera', system: 'rueda-delantera' },
  { id: 'transmision', name: 'Transmisión', system: 'transmision' },
  { id: 'suspension', name: 'Suspensión', system: 'suspension-delantera' },
];
const SOON = [
  { name: 'Ensamblaje final', meta: '7 bloques sobre el chasis' },
  { name: 'Showroom', meta: 'La moto terminada en la plataforma, «Arrancar» y modo foto.', wide: true },
];

const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

function recordLine(record) {
  if (!record) return null;
  return `Récord: ${record.hints} pistas · ${record.attempts} intentos · ${formatDuration(record.timeMs)}`;
}

/**
 * @param {object} context  see pages/experience.js
 * @param {{ act: 'workshop' }} _route
 * @param {{ signal: AbortSignal }} options
 */
export function mountWorkshop(context, _route, { signal }) {
  if (signal.aborted) return null;
  const { catalog, navbar, storage } = context;
  const root = document.documentElement;
  const previousAct = root.dataset.act;
  root.dataset.act = 'workshop';
  navbar.setForced(true);
  window.scrollTo({ top: 0, behavior: 'auto' });
  const section = document.querySelector('.workshop');
  section.hidden = false;

  const pieces = system => catalog.parts.filter(part => part.system === system).length;
  const heading = element('h1', '', 'Taller');
  const lead = element('p', 'workshop-lead', 'Monta los conjuntos clave y termina la moto.');
  const grid = element('div', 'workshop-grid');
  const status = element('p', 'workshop-status');
  status.setAttribute('role', 'status');

  function render() {
    const summary = new Map(missionSummary(storage).map(entry => [entry.id, entry]));
    const cards = CARDS.map(({ id, name, system }, index) => {
      const { completed, record } = summary.get(id) ?? { completed: false, record: null };
      const card = element('article', 'workshop-card glass');
      card.append(element('h2', '', name));
      card.append(element('p', 'workshop-meta', `${pieces(system)} piezas · ${MISSIONS[id].moves.length} pasos`));
      const line = recordLine(record);
      if (line) card.append(element('p', 'workshop-meta', line));
      const foot = element('div', 'workshop-foot');
      if (completed) foot.append(element('span', 'workshop-badge done', 'Hecha ✓'));
      const action = element('a', 'pill ink', completed ? 'Repetir' : 'Empezar');
      action.setAttribute('aria-label', `${completed ? 'Repetir' : 'Empezar'}: ${name}`);
      if (MISSION_PRESENTATIONS[id]) {
        action.href = `/taller/${id}`;
        action.dataset.route = `/taller/${id}`;
      } else action.href = LEGACY_MISSION_PAGES[id];
      action.dataset.focusKey = `workshop:${id}`;
      if (index === 0) action.dataset.autofocus = '';
      foot.append(action);
      card.append(foot);
      return card;
    });
    const soon = SOON.map(({ name, meta, wide }) => {
      const card = element('article', `workshop-card glass soon${wide ? ' wide' : ''}`);
      card.append(element('h2', '', name), element('p', 'workshop-meta', meta));
      card.append(element('span', 'workshop-badge', 'Próximamente'));
      return card;
    });
    grid.replaceChildren(...cards, ...soon);
  }

  // Progress backup: same rules as before (size limit, preview, confirmation).
  const backup = element('div', 'workshop-backup');
  const exportButton = element('button', 'pill glass', 'Exportar progreso');
  exportButton.type = 'button';
  const importButton = element('button', 'pill glass', 'Importar progreso');
  importButton.type = 'button';
  const picker = element('input');
  picker.type = 'file';
  picker.accept = '.json,application/json';
  picker.hidden = true;
  const dialog = element('dialog', 'workshop-dialog glass');
  const dialogTitle = element('h2', '', 'Revisar respaldo');
  const preview = element('ul');
  const form = element('form', 'workshop-foot');
  form.method = 'dialog';
  const cancel = element('button', 'pill glass', 'Cancelar');
  cancel.value = 'cancel';
  const apply = element('button', 'pill ink', 'Aplicar');
  apply.value = 'apply';
  form.append(cancel, apply);
  dialog.append(dialogTitle, preview, form);
  backup.append(exportButton, importButton, picker, status, dialog);
  let imported = null;

  exportButton.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(createBackup(storage), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'taller-moto-respaldo.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = 'Respaldo preparado para descargar.';
  });
  importButton.addEventListener('click', () => picker.click());
  picker.addEventListener('change', async () => {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file) return;
    imported = null;
    status.textContent = '';
    try {
      if (file.size > backupMaxBytes)
        throw new Error('El archivo es demasiado grande para un respaldo de Taller Moto.');
      imported = parseBackup(await file.text());
      const merged = mergeBackup(createBackup(storage), imported);
      const items = [
        `Rueda delantera · ${Math.max(...Object.values(merged.missions.rueda?.runs ?? {}).map(r => r.done.length), 0)}/${MISSIONS.rueda.moves.length} pasos`,
        `Transmisión · Guiado ${merged.transmision.guided}/3 · Reto ${merged.transmision.challenge.step}/3`,
        `Suspensión · ${[0, 1].filter(side => merged.suspension.mounted & (1 << side)).length}/2 muelles`,
      ];
      preview.replaceChildren(...items.map(text => element('li', '', text)));
      dialog.returnValue = 'cancel';
      dialog.showModal();
    } catch (error) {
      status.textContent = error.message;
    }
  });
  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'apply' && imported) {
      status.textContent = applyBackup(storage, imported)
        ? 'Respaldo aplicado.'
        : 'El navegador no guardó todos los cambios. Puedes volver a intentar la importación.';
      render();
    }
    imported = null;
    importButton.focus();
  });

  render();
  section.replaceChildren(heading, lead, grid, backup);
  const onStorage = () => render();
  window.addEventListener('storage', onStorage);

  return {
    // The hub is DOM only: the 3D arriving must not remount it (an open import dialog would vanish).
    stageless: true,
    dispose() {
      window.removeEventListener('storage', onStorage);
      if (dialog.open) dialog.close();
      section.replaceChildren();
      section.hidden = true;
      navbar.setForced(false);
      if (previousAct == null) delete root.dataset.act;
      else root.dataset.act = previousAct;
    },
  };
}

// «Tu progreso»: the navbar's counter and the panel it opens, with the state of every mission and the
// copy the visitor can download and load again (size limit, preview and confirmation).
import { MISSIONS, applyBackup, backupMaxBytes, createBackup, mergeBackup, parseBackup } from '@despiece/assembly-core';
import { button, element } from '../missions/dom.js';

const SVG = 'http://www.w3.org/2000/svg';
const RADIUS = 10.5;
const GAP = 3;

/** A ring with one arc per mission. */
function createRing(count) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 26 26');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('progress-ring');
  const turn = 2 * Math.PI * RADIUS;
  const arcs = Array.from({ length: count }, (_, i) => {
    const arc = document.createElementNS(SVG, 'circle');
    arc.setAttribute('cx', '13');
    arc.setAttribute('cy', '13');
    arc.setAttribute('r', String(RADIUS));
    arc.setAttribute('stroke-dasharray', `${turn / count - GAP} ${turn}`);
    arc.setAttribute('stroke-dashoffset', String((-i * turn) / count));
    svg.append(arc);
    return arc;
  });
  return { svg, fill: done => arcs.forEach((arc, i) => arc.classList.toggle('done', i < done)) };
}

/**
 * @param {HTMLElement} host  the navbar; the panel hangs from it
 * @param {{ storage: import('@despiece/assembly-core').StoragePort,
 *   progress: ReturnType<typeof import('./saved-progress.js').createSavedProgress> }} options
 */
export function createProgressPanel(host, { storage, progress }) {
  const total = Object.keys(MISSIONS).length;
  const ring = createRing(total);
  const text = element('span', 'progress-text');
  const toggle = button('progress-toggle', '', () => setOpen(panel.hidden));
  toggle.setAttribute('aria-controls', 'tu-progreso');
  toggle.append(text, ring.svg);

  const panel = element('section', 'progress-panel');
  panel.id = 'tu-progreso';
  panel.setAttribute('aria-label', 'Tu progreso');
  const list = element('ul');
  const status = element('p', 'progress-status');
  status.setAttribute('role', 'status');
  const picker = element('input');
  picker.type = 'file';
  picker.accept = '.json,application/json';
  picker.hidden = true;
  const load = button('pill ghost', 'Cargar copia', () => picker.click());
  const actions = element('div', 'progress-actions');
  actions.append(button('pill ghost', 'Descargar copia', download), load, picker);
  panel.append(
    element('h2', '', 'Tu progreso'),
    list,
    element('p', '', 'Se guarda en este navegador. Descarga una copia para llevarlo a otro.'),
    actions,
    status,
  );

  // The dialog lives outside the navbar, whose transform would trap it.
  const dialog = element('dialog', 'progress-dialog');
  const preview = element('ul');
  const form = element('form', 'progress-actions');
  form.method = 'dialog';
  const cancel = element('button', 'pill ghost', 'Cancelar');
  cancel.value = 'cancel';
  const apply = element('button', 'pill ink', 'Cargar copia');
  apply.value = 'apply';
  form.append(cancel, apply);
  dialog.setAttribute('aria-label', 'Revisar la copia');
  dialog.append(element('h2', '', 'Revisar la copia'), preview, form);
  let imported = null;

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) status.textContent = '';
  }

  function render() {
    const missions = progress.summary();
    const done = missions.filter(({ completed }) => completed).length;
    ring.fill(done);
    text.textContent = `${done} de ${total} armadas`;
    toggle.setAttribute('aria-label', `Tu progreso: ${done} de ${total} armadas`);
    list.replaceChildren(
      ...missions.map(({ id, completed, step }) => {
        const { title, moves } = MISSIONS[id];
        const item = element('li', '', title);
        const state = completed ? 'Hecha' : step ? `${step} de ${moves.length}` : 'Sin empezar';
        item.append(element('span', '', state));
        return item;
      }),
    );
  }

  function download() {
    const blob = new Blob([JSON.stringify(createBackup(storage), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = element('a');
    link.href = url;
    link.download = 'despiece-copia.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = 'Copia lista para descargar.';
  }

  picker.addEventListener('change', async () => {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file) return;
    imported = null;
    status.textContent = '';
    try {
      if (file.size > backupMaxBytes) throw new Error('El archivo es demasiado grande para una copia de Despiece.');
      imported = parseBackup(await file.text());
      const merged = mergeBackup(createBackup(storage), imported);
      preview.replaceChildren(
        ...Object.values(MISSIONS).map(({ id, title, moves }) => {
          const done = Math.max(0, ...Object.values(merged.missions[id].runs).map(run => run.done.length));
          return element('li', '', `${title}: ${done} de ${moves.length} pasos`);
        }),
      );
      dialog.returnValue = 'cancel';
      dialog.showModal();
    } catch (error) {
      status.textContent = error.message;
    }
  });
  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'apply' && imported) {
      status.textContent = applyBackup(storage, imported)
        ? 'Copia cargada.'
        : 'El navegador no guardó todos los cambios. Puedes volver a cargar la copia.';
      progress.notify();
    }
    imported = null;
    load.focus();
  });

  const onPress = event => {
    if (!panel.hidden && !host.contains(event.target) && !dialog.contains(event.target)) setOpen(false);
  };
  // Capture: Escape closes the panel before an act below reacts to it.
  const onKey = event => {
    if (event.key !== 'Escape' || panel.hidden || dialog.open) return;
    event.stopPropagation();
    setOpen(false);
    toggle.focus();
  };
  document.addEventListener('pointerdown', onPress, { capture: true });
  document.addEventListener('keydown', onKey, { capture: true });

  setOpen(false);
  render();
  progress.subscribe(render);
  host.querySelector('.navbar-end').append(toggle);
  host.append(panel);
  document.body.append(dialog);

  return { render, close: () => setOpen(false) };
}

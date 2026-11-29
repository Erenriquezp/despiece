// Mission HUD, owner's option B: title and step top left, mode and tools top right, the part chips and
// «Colocar pieza» in a bottom bar like the Explore dock. Real buttons and links throughout.
import { formatDuration } from '../experience/format.js';

const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const button = (className, text, onClick) => {
  const node = element('button', className, text);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
};

/**
 * @param {HTMLElement} section
 * @param {{ title: string, moves: { id: string, label: string }[] }} def
 * @param {{ chips: Record<string, string>, details: Record<string, string>, next: string }} presentation
 * @param {Record<string, Function>} handlers onSelect(id), onPlace, onHint, onUndo, onReset, onMode(mode), onSpin
 */
export function createHud(section, def, presentation, handlers) {
  const title = element('div', 'mission-title glass');
  const step = element('p', 'mission-step');
  const heading = element('h2');
  const detail = element('p', 'mission-detail');
  title.append(step, heading, detail);

  const tools = element('div', 'mission-tools glass');
  tools.setAttribute('role', 'group');
  tools.setAttribute('aria-label', 'Opciones de la misión');
  const modes = element('div', 'seg');
  const modeButtons = {
    guiado: button('', 'Guiado', () => handlers.onMode('guiado')),
    reto: button('', 'Reto', () => handlers.onMode('reto')),
  };
  modes.append(modeButtons.guiado, modeButtons.reto);
  const hint = button('pill ghost', 'Pista', () => handlers.onHint());
  const undo = button('pill ghost', 'Deshacer', () => handlers.onUndo());
  const reset = button('pill ghost', 'Reiniciar', () => handlers.onReset());
  tools.append(modes, hint, undo, reset);

  const bar = element('div', 'mission-bar glass');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Piezas');
  const chips = new Map(
    def.moves.map(move => {
      const chip = button('mission-chip', presentation.chips[move.id] ?? move.label, () => handlers.onSelect(move.id));
      chip.dataset.focusKey = `move:${move.id}`;
      return [move.id, chip];
    }),
  );
  const place = button('pill ink mission-place', 'Colocar pieza', () => handlers.onPlace());
  place.dataset.autofocus = '';
  place.dataset.focusKey = 'mission-place';
  bar.append(...chips.values(), place);

  const message = element('p', 'mission-message');
  message.setAttribute('aria-live', 'polite');

  const done = element('div', 'mission-done glass');
  done.hidden = true;
  const doneTitle = element('h2', '', `¡${def.title} montada!`);
  const doneStats = element('p', 'mission-stats');
  const spin = button('pill glass', 'Probar giro', () => handlers.onSpin());
  const back = element('a', 'pill glass', 'Volver al taller');
  back.href = '/taller';
  back.dataset.route = '/taller';
  const next = element('a', 'pill ink', 'Siguiente misión');
  next.href = presentation.next;
  const doneActions = element('div', 'card-actions');
  doneActions.append(spin, back, next);
  done.append(doneTitle, doneStats, doneActions);

  section.replaceChildren(title, tools, bar, message, done);

  return {
    /** @param {{ run: object, selected: string | null, available: string[], busy: boolean, showNext: boolean }} state */
    render({ run, selected, available, busy, showNext }) {
      const total = def.moves.length;
      const current = selected ?? (run.mode === 'guiado' ? available[0] : null);
      const move = def.moves.find(candidate => candidate.id === current);
      step.textContent = `${def.title} · ${Math.min(run.done.length + 1, total)} / ${total}`;
      heading.textContent = run.completed ? 'Montaje completo' : move ? move.label : 'Elige la pieza siguiente';
      detail.textContent = run.completed ? '' : move ? (presentation.details[move.id] ?? '') : '';
      for (const [id, chip] of chips) {
        const state = run.done.includes(id) ? 'done' : showNext && available[0] === id ? 'next' : 'pending';
        chip.dataset.state = state;
        chip.setAttribute('aria-pressed', String(id === current));
        chip.disabled = state === 'done' || run.completed;
      }
      modeButtons.guiado.setAttribute('aria-pressed', String(run.mode === 'guiado'));
      modeButtons.reto.setAttribute('aria-pressed', String(run.mode === 'reto'));
      hint.hidden = run.mode !== 'reto' || run.completed;
      undo.disabled = run.done.length === 0;
      place.disabled = run.completed;
      bar.setAttribute('aria-busy', String(busy));
    },
    say(text) {
      message.textContent = text;
    },
    showDone(run, spinning) {
      doneStats.textContent = `${run.attempts} intentos · ${run.hints} pistas · ${formatDuration(run.elapsedMs)}`;
      spin.textContent = spinning ? 'Pausar giro' : 'Probar giro';
      spin.setAttribute('aria-pressed', String(spinning));
      done.hidden = false;
    },
    hideDone() {
      done.hidden = true;
    },
    dispose() {
      section.replaceChildren();
    },
  };
}

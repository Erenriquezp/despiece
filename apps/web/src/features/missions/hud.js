// Mission HUD, owner's option B: title and step top left, mode and tools top right, the part chips and
// «Colocar pieza» in a bottom bar like the Explore dock. Real buttons and links throughout.
import { formatDuration } from '../experience/format.js';
import { button, element } from './dom.js';

/**
 * @param {HTMLElement} section
 * @param {{ title: string, moves: { id: string, label: string, offers?: string[] }[] }} def
 * @param {{ chips: Record<string, string>, details: Record<string, string>, next: string, nextLabel?: string, doneTitle: string, targets?: Record<string, string> }} presentation
 * @param {Record<string, Function>} handlers onSelect(id), onPlace(target?), onHint, onUndo, onReset, onMode(mode)
 * @param {{ controls: HTMLElement } | null} reward  its controls go in the done card
 */
export function createHud(section, def, presentation, handlers, reward = null) {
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
  place.dataset.focusKey = 'mission-place';
  // A move with several targets (suspension: either leg) names the target on the button itself, so
  // a keyboard player makes the same choice as a pointer player (missions design §5).
  const offers = [...new Set(def.moves.flatMap(move => move.offers ?? []))];
  const targets = new Map(
    offers.map(offer => {
      const target = button('pill ink mission-place', presentation.targets?.[offer] ?? offer, () =>
        handlers.onPlace(offer),
      );
      target.dataset.focusKey = `target:${offer}`;
      target.hidden = true;
      return [offer, target];
    }),
  );
  (targets.values().next().value ?? place).dataset.autofocus = '';
  bar.append(...chips.values(), place, ...targets.values());

  const message = element('p', 'mission-message');
  message.setAttribute('aria-live', 'polite');

  const done = element('div', 'mission-done glass');
  done.hidden = true;
  const doneTitle = element('h2', '', presentation.doneTitle);
  const doneStats = element('p', 'mission-stats');
  const doneActions = element('div', 'card-actions');
  // The last mission so far leads back to the hub: one link, not two to the same place.
  const toHub = presentation.next === '/taller';
  if (!toHub) {
    const back = element('a', 'pill glass', 'Volver al banco');
    back.href = '/taller';
    back.dataset.route = '/taller';
    doneActions.append(back);
  }
  const next = element('a', 'pill ink', presentation.nextLabel ?? (toHub ? 'Volver al banco' : 'Siguiente misión'));
  next.href = presentation.next;
  next.dataset.route = presentation.next;
  doneActions.append(next);
  done.append(doneTitle, doneStats, ...(reward ? [reward.controls] : []), doneActions);

  section.replaceChildren(title, tools, bar, message, done);

  // The bar wraps to as many rows as its chips need: the tools and the message sit on top of it.
  const fitBar = () => section.style.setProperty('--bar-height', `${bar.offsetHeight}px`);
  fitBar();
  const barSize = new ResizeObserver(fitBar);
  barSize.observe(bar);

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
      const choose = move?.offers ?? [];
      place.hidden = choose.length > 0;
      place.disabled = run.completed;
      for (const [offer, target] of targets) {
        target.hidden = !choose.includes(offer);
        target.disabled = run.completed;
      }
      bar.setAttribute('aria-busy', String(busy));
    },
    /** CSS pixels covered at the bottom of the screen: the done card, or the bar and, on a phone, the tools. */
    coveredBottom() {
      fitBar();
      const tops = [done, bar, tools]
        .map(node => node.getBoundingClientRect().top)
        .filter(top => top > innerHeight / 2);
      return innerHeight - Math.min(innerHeight, ...tops) + 8;
    },
    say(text) {
      message.textContent = text;
    },
    showDone(run) {
      doneStats.textContent = `${run.attempts} intentos · ${run.hints} pistas · ${formatDuration(run.elapsedMs)}`;
      done.hidden = false;
      section.dataset.done = '';
    },
    hideDone() {
      done.hidden = true;
      delete section.dataset.done;
    },
    dispose() {
      barSize.disconnect();
      section.style.removeProperty('--bar-height');
      delete section.dataset.done;
      section.replaceChildren();
    },
  };
}

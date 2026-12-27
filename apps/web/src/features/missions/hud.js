// Mission HUD: the mode and tools go in the mission's bar (mission-head.js), and one panel at the bottom
// holds the current step, the part chips and «Colocar pieza». Real buttons and links throughout.
import { formatDuration } from '../experience/format.js';
import { createSoundToggle } from '../audio/sound-toggle.js';
import { button, element } from './dom.js';
import { icon } from './icons.js';

/**
 * @param {HTMLElement} section
 * @param {ReturnType<typeof import('./mission-head.js').createMissionHead>} head  already in the section
 * @param {{ title: string, moves: { id: string, label: string, offers?: string[] }[] }} def
 * @param {{ chips: Record<string, string>, details: Record<string, string>, next: string, nextLabel?: string, doneTitle: string, targets?: Record<string, string> }} presentation
 * @param {Record<string, Function>} handlers onSelect(id), onPlace(target?), onHint, onUndo, onReset, onMode(mode)
 * @param {{ controls: HTMLElement } | null} reward  its controls go in the done card
 * @param {ReturnType<typeof import('../audio/sound.js').createSound> | null} sound  adds its switch to the options
 */
export function createHud(section, head, def, presentation, handlers, reward = null, sound = null) {
  const brief = element('div', 'mission-brief');
  const heading = element('h2');
  const detail = element('p', 'mission-detail');
  brief.append(heading, detail);
  // What to do next, also for whoever keeps the focus on «Colocar pieza».
  brief.setAttribute('aria-live', 'polite');
  brief.setAttribute('aria-atomic', 'true');

  const tools = element('div', 'mission-tools');
  tools.id = 'opciones-mision';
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
  const soundToggle = sound && createSoundToggle(sound, { className: 'pill ghost' });
  tools.append(modes, undo, reset, ...(soundToggle ? [soundToggle.element] : []));
  // Narrow screens fold the tools behind one button; the hint stays at hand.
  const more = button('mission-more', '', () => setToolsOpen(!head.options.hasAttribute('data-open')));
  more.setAttribute('aria-label', 'Opciones de la misión');
  more.setAttribute('aria-controls', tools.id);
  more.append(icon('more'));
  function setToolsOpen(open) {
    head.options.toggleAttribute('data-open', open);
    more.setAttribute('aria-expanded', String(open));
  }
  setToolsOpen(false);
  tools.addEventListener('click', () => setToolsOpen(false));
  const onPress = event => {
    if (!head.options.contains(event.target)) setToolsOpen(false);
  };
  const onKey = event => {
    if (event.key !== 'Escape' || !head.options.hasAttribute('data-open')) return;
    setToolsOpen(false);
    more.focus();
  };
  document.addEventListener('pointerdown', onPress, { capture: true });
  document.addEventListener('keydown', onKey);
  head.options.append(hint, tools, more);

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
  const tray = element('div', 'mission-chips');
  tray.append(...chips.values());
  const actions = element('div', 'mission-actions');
  actions.append(place, ...targets.values());
  bar.append(brief, tray, actions);

  const message = element('p', 'mission-message');
  message.setAttribute('aria-live', 'polite');

  const done = element('div', 'mission-done glass');
  done.hidden = true;
  const doneTitle = element('h2', '', presentation.doneTitle);
  const doneStats = element('p', 'mission-stats');
  const doneRank = element('p', 'mission-rank');
  doneRank.setAttribute('role', 'status');
  const doneActions = element('div', 'card-actions');
  // The last mission so far leads back to the hub: one link, not two to the same place.
  const toHub = presentation.next === '/taller';
  if (!toHub) {
    const back = element('a', 'pill glass', 'Volver a Armar');
    back.href = '/taller';
    back.dataset.route = '/taller';
    doneActions.append(back);
  }
  const next = element('a', 'pill ink', presentation.nextLabel ?? (toHub ? 'Volver a Armar' : 'Siguiente misión'));
  next.href = presentation.next;
  next.dataset.route = presentation.next;
  doneActions.append(next);
  done.append(doneTitle, doneStats, doneRank, ...(reward ? [reward.controls] : []), doneActions);

  section.append(bar, message, done);

  // The message sits on top of the bar, whatever its height.
  const fitBar = () => section.style.setProperty('--bar-height', `${bar.offsetHeight}px`);
  fitBar();
  const barSize = new ResizeObserver(fitBar);
  barSize.observe(bar);

  return {
    /** @param {{ run: object, selected: string | null, available: string[], busy: boolean, showNext: boolean }} state */
    render({ run, selected, available, busy, showNext }) {
      const current = selected ?? (run.mode === 'guiado' ? available[0] : null);
      const move = def.moves.find(candidate => candidate.id === current);
      head.render(run);
      heading.textContent = run.completed ? 'Armado completo' : move ? move.label : 'Elige la pieza siguiente';
      detail.textContent = run.completed ? '' : move ? (presentation.details[move.id] ?? '') : '';
      for (const [id, chip] of chips) {
        const state = run.done.includes(id) ? 'done' : showNext && available[0] === id ? 'next' : 'pending';
        chip.dataset.state = state;
        chip.setAttribute('aria-pressed', String(id === current));
        chip.disabled = state === 'done' || run.completed;
        // The tray scrolls sideways on a phone: keep the current piece in view.
        if (id === current) tray.scrollTo({ left: chip.offsetLeft - (tray.clientWidth - chip.offsetWidth) / 2 });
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
    /** CSS pixels covered at the bottom of the screen: the done card, or the bar. */
    coveredBottom() {
      fitBar();
      const tops = [done, bar].map(node => node.getBoundingClientRect().top).filter(top => top > 0);
      return innerHeight - Math.min(innerHeight, ...tops) + 8;
    },
    say(text) {
      message.textContent = text;
    },
    showDone(run) {
      doneStats.textContent = `${run.attempts} intentos, ${run.hints} pistas, ${formatDuration(run.elapsedMs)}`;
      doneRank.textContent = '';
      done.hidden = false;
      section.dataset.done = '';
    },
    /** How the run compares: it comes from the API, later or never. */
    showRank(text) {
      doneRank.textContent = text;
    },
    hideDone() {
      done.hidden = true;
      delete section.dataset.done;
    },
    dispose() {
      barSize.disconnect();
      soundToggle?.dispose();
      document.removeEventListener('pointerdown', onPress, { capture: true });
      document.removeEventListener('keydown', onKey);
      section.style.removeProperty('--bar-height');
      delete section.dataset.done;
      section.replaceChildren();
    },
  };
}

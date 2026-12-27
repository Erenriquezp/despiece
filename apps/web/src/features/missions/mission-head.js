// The bar a mission shows instead of the navbar: the way back, which mission this is and how far it has
// got, and room on the right for the mission's options.
import { element } from './dom.js';
import { icon } from './icons.js';

/** @param {{ title: string, moves: object[] }} def */
export function createMissionHead(def) {
  const total = def.moves.length;
  const head = element('header', 'mission-head');
  const back = element('a', 'mission-back');
  back.href = '/taller';
  back.dataset.route = '/taller';
  back.dataset.focusKey = 'mission-back';
  back.append(icon('back'), 'Armar');

  const where = element('div', 'mission-where');
  const ticks = element('span', 'mission-ticks');
  ticks.setAttribute('aria-hidden', 'true');
  const marks = def.moves.map(() => element('i'));
  ticks.append(...marks);
  const step = element('span', 'mission-step');
  step.setAttribute('role', 'status'); // a placed part is heard as «Paso 3 de 6»
  where.append(element('h1', '', def.title), ticks, step);

  const options = element('div', 'mission-options');
  head.append(back, where, options);

  return {
    element: head,
    options,
    /** @param {{ done: string[], completed: boolean }} run */
    render({ done, completed }) {
      marks.forEach((mark, i) => {
        mark.dataset.state = i < done.length ? 'done' : i === done.length ? 'current' : 'pending';
      });
      step.textContent = completed ? 'Terminada' : `Paso ${done.length + 1} de ${total}`;
    },
  };
}

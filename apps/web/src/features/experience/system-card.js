// The card of the chosen system in Explore: what it is, the pieces worth pointing at, what can be done
// with it and the way to its neighbours. Built once; `show` only changes its contents.
import { SYSTEM_CONTENT, highlightsOf } from '../../domain/systems-content.js';
import { button, element } from '../missions/dom.js';
import { icon } from '../missions/icons.js';

/**
 * @param {object} catalog
 * @param {string[]} systems  in the order «anterior» and «siguiente» follow
 * @param {{ onOpen: (id: string) => void, onIsolate: () => void,
 *   onPiece: (parts: number[] | null) => void }} handlers  onPiece: the pieces to light, or none
 */
export function createSystemCard(catalog, systems, { onOpen, onIsolate, onPiece }) {
  const nameOf = id => catalog.systems.get(id).name;
  const card = element('article', 'system-card glass');
  card.hidden = true;

  const about = element('div', 'card-about');
  about.setAttribute('aria-live', 'polite');
  const title = element('h2');
  title.tabIndex = -1;
  const summary = element('p');
  about.append(title, summary);

  const details = element('div', 'card-pieces');
  const pieces = element('div', 'card-highlights');
  pieces.setAttribute('role', 'group');
  pieces.setAttribute('aria-label', 'Piezas destacadas');
  const count = element('p', 'card-count');
  details.append(pieces, count);

  const actions = element('div', 'card-actions');
  const mission = element('a', 'pill ink', 'Armar esta parte');
  mission.dataset.focusKey = 'card-mission';
  const isolate = button('pill ghost', 'Aislar', onIsolate);
  isolate.dataset.focusKey = 'card-isolate';
  actions.append(mission, isolate);

  const step = (className, name, by) => {
    const node = button(`round ${className}`, '', () => onOpen(neighbour(by)));
    node.dataset.focusKey = className;
    node.append(icon(name));
    return node;
  };
  const previous = step('card-previous', 'back', -1);
  const next = step('card-next', 'next', 1);
  card.append(previous, about, details, actions, next);

  let current = systems[0];
  let pinned = null;
  const neighbour = by => systems[(systems.indexOf(current) + by + systems.length) % systems.length];

  function pin(node) {
    pinned = node;
    for (const piece of pieces.children) piece.setAttribute('aria-pressed', String(piece === node));
  }

  return {
    element: card,
    title,
    show(id) {
      current = id;
      const { color, summary: text, mission: route } = SYSTEM_CONTENT[id];
      const dot = element('i', 'dot');
      dot.style.background = color;
      title.replaceChildren(dot, nameOf(id));
      summary.textContent = text;
      count.textContent = `${catalog.parts.filter(part => part.system === id).length} piezas en total`;
      pieces.replaceChildren(
        ...highlightsOf(catalog, id).map(({ label, parts }) => {
          // Pointing lights a piece for a moment; a press keeps it lit (touch, keyboard).
          const piece = button('piece', label, () => {
            pin(pinned === piece ? null : piece);
            onPiece(pinned ? parts : null);
          });
          piece.parts = parts;
          piece.addEventListener('pointerenter', event => event.pointerType === 'mouse' && onPiece(parts));
          piece.addEventListener('pointerleave', () => onPiece(pinned?.parts ?? null));
          return piece;
        }),
      );
      pin(null);
      mission.hidden = !route;
      if (route) mission.href = mission.dataset.route = route;
      previous.setAttribute('aria-label', `Anterior: ${nameOf(neighbour(-1))}`);
      next.setAttribute('aria-label', `Siguiente: ${nameOf(neighbour(1))}`);
    },
    setIsolated(isolated) {
      isolate.setAttribute('aria-pressed', String(isolated));
    },
    /** Without 3D there is nothing to isolate or to light. */
    setStatic() {
      isolate.hidden = true;
      card.dataset.static = '';
    },
  };
}

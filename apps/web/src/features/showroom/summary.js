// The showroom's panel: what the visitor has built, with the time and hints of each last completed run.
import { showroomSummary } from '@despiece/assembly-core';
import { formatDuration } from '../experience/format.js';
import { element } from '../missions/dom.js';

const routeLink = (className, text, href) => {
  const link = element('a', className, text);
  link.href = href;
  link.dataset.route = href;
  return link;
};

const hintsText = hints => (hints === null ? '— pistas' : `${hints} ${hints === 1 ? 'pista' : 'pistas'}`);

/** @param {import('@despiece/assembly-core').StoragePort} storage @param {number} pieces */
export function createSummary(storage, pieces) {
  const panel = element('aside', 'showroom-panel glass');
  panel.setAttribute('aria-label', 'Resumen');
  panel.append(element('h1', '', 'Vitrina'));
  panel.append(element('p', 'showroom-lead', `${pieces} piezas. La ${pieces + 1} eres tú.`));

  const missions = showroomSummary(storage);
  const done = missions.filter(({ completed }) => completed).length;
  if (!done) {
    panel.append(
      element('p', '', 'Todavía no has montado ningún conjunto.'),
      routeLink('pill ink', 'Ir al banco', '/taller'),
    );
    return panel;
  }
  const details = element('details');
  details.open = !matchMedia('(max-width: 600px)').matches;
  details.append(element('summary', '', `${done} de ${missions.length} misiones hechas`));
  const list = element('ul');
  for (const { id, title, completed, hints, timeMs } of missions) {
    const item = element('li', completed ? 'done' : '');
    item.append(element('span', '', title));
    if (completed) item.append(element('span', 'showroom-stat', `${formatDuration(timeMs)} · ${hintsText(hints)}`));
    else item.append(routeLink('', 'Montar', `/taller/${id}`));
    list.append(item);
  }
  details.append(list);
  panel.append(details);
  return panel;
}

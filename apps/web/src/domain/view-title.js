// The tab's title for each view, so history, tabs and screen readers tell them apart.
const PRODUCT = 'Despiece';

/** @param {Record<string, string>} names @param {string | null} id */
const nameOf = (names, id) => (id && Object.hasOwn(names, id) ? names[id] : null);

/**
 * @param {import('./router.js').Route} route
 * @param {{ missions: Record<string, string>, systems: Record<string, string> }} names titles by id
 * @returns {string | null} null for the story, which keeps the document's own title
 */
export function viewTitle(route, { missions, systems }) {
  /** @param {(string | null)[]} parts */
  const join = (...parts) => [...parts, PRODUCT].filter(Boolean).join(' · ');
  if (route.act === 'explore') return join(nameOf(systems, route.system), 'Explorar');
  if (route.act === 'workshop') return join('Armar');
  if (route.act === 'mission') return join(nameOf(missions, route.mission), 'Armar');
  if (route.act === 'showroom') return join('Vitrina');
  return null;
}

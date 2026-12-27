// Routes of the experience shell (ADR 0008).
// Pure: no DOM; the page applies redirects with location.replace and history.pushState.

/**
 * @typedef {{ act: 'intro' } | { act: 'explore', system: string | null } | { act: 'workshop' } | { act: 'mission', mission: string } | { act: 'showroom', share?: string }} Route
 * @typedef {Route | { redirect: string }} RouteResult
 */

const EXPLORE = /^\/explorar(?:\/([a-z0-9-]+))?\/?$/;
const SHARED = /^\/v\/([^/]*)\/?$/;
const SHARE_ID = /^[\w-]{10}$/;
const WORKSHOP = /^\/taller(?:\/([a-z0-9-]+))?\/?$/;

/**
 * @param {string} pathname
 * @param {string} [search]
 * @returns {RouteResult}
 */
export function parseRoute(pathname, search = '') {
  if (pathname === '/' || pathname === '/index.html') {
    // The front-wheel mission used to live at the root (?nivel=montaje|desmontaje).
    if (new URLSearchParams(search).has('nivel')) return { redirect: '/taller/rueda' };
    return { act: 'intro' };
  }
  // Retired pages (Phase 4): the missions and the workshop now live in the shell.
  if (pathname === '/rueda.html') return { redirect: '/taller/rueda' };
  if (pathname === '/transmision.html') return { redirect: '/taller/transmision' };
  if (pathname === '/suspension.html') return { redirect: '/taller/suspension' };
  if (pathname === '/taller.html' || pathname === '/evaluacion.html') return { redirect: '/taller' };
  if (/^\/showroom\/?$/.test(pathname)) return { act: 'showroom' };
  // A shared view of the showroom. An address cut short on its way still leads there.
  const shared = SHARED.exec(pathname);
  if (shared) return SHARE_ID.test(shared[1]) ? { act: 'showroom', share: shared[1] } : { redirect: '/showroom' };
  const explore = EXPLORE.exec(pathname);
  if (explore) return { act: 'explore', system: explore[1] ?? null };
  const workshop = WORKSHOP.exec(pathname);
  if (workshop) return workshop[1] ? { act: 'mission', mission: workshop[1] } : { act: 'workshop' };
  return { act: 'intro' };
}

/**
 * @param {Route} route
 * @returns {string}
 */
export function formatRoute(route) {
  if (route.act === 'explore') return route.system ? `/explorar/${route.system}` : '/explorar';
  if (route.act === 'workshop') return '/taller';
  if (route.act === 'mission') return `/taller/${route.mission}`;
  if (route.act === 'showroom') return route.share ? `/v/${route.share}` : '/showroom';
  return '/';
}

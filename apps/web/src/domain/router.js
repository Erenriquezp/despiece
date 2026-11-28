// Routes of the experience shell (ADR 0008): '/' intro, '/explorar' and '/explorar/:sistema'.
// Pure: no DOM; the page applies redirects with location.replace and history.pushState.

/**
 * @typedef {{ act: 'intro' } | { act: 'explore', system: string | null }} Route
 * @typedef {Route | { redirect: string }} RouteResult
 */

const EXPLORE = /^\/explorar(?:\/([a-z0-9-]+))?\/?$/;

/**
 * @param {string} pathname
 * @param {string} [search]
 * @returns {RouteResult}
 */
export function parseRoute(pathname, search = '') {
  if (pathname === '/' || pathname === '/index.html') {
    // The front-wheel mission used to live at the root (?nivel=montaje|desmontaje).
    if (new URLSearchParams(search).has('nivel')) return { redirect: `/rueda.html${search}` };
    return { act: 'intro' };
  }
  const explore = EXPLORE.exec(pathname);
  if (explore) return { act: 'explore', system: explore[1] ?? null };
  return { act: 'intro' };
}

/**
 * @param {Route} route
 * @returns {string}
 */
export function formatRoute(route) {
  if (route.act === 'explore') return route.system ? `/explorar/${route.system}` : '/explorar';
  return '/';
}

// One act mounted at a time (ADR 0004): switching disposes the previous act before mounting the
// next, and a new system inside Explore is a selection, not a remount.

/**
 * @param {{ intro: Function, explore: Function }} factories  (context, route) => { select?, dispose }
 */
export function createActSwitcher(factories) {
  let name = null;
  let act = null;
  return {
    show(route, context) {
      if (route.act === name) {
        if (route.act === 'explore') act.select(route.system);
        return;
      }
      act?.dispose();
      name = route.act;
      act = factories[route.act](context, route);
    },
    current: () => name,
    dispose() {
      act?.dispose();
      act = null;
      name = null;
    },
  };
}

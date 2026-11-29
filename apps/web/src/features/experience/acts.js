/** @typedef {import('../../domain/router.js').Route} Route */
/** @typedef {{ signal: AbortSignal }} TransitionOptions */
/**
 * @typedef {object} Act
 * @property {() => void} dispose Restore all stage state and release resources owned by this act.
 * @property {(route: Route) => void} [select]
 * @property {boolean} [stageless] Never touches the stage, so the 3D arriving does not remount it.
 * @property {(next: Route, options: TransitionOptions) => Promise<void>} [leave] Restore leave state before settling on abort.
 */
/**
 * A factory checks its signal after each await. On abort it disposes its partial act and returns null.
 * @typedef {(context: object, route: Route, options: TransitionOptions) => Act | null | Promise<Act | null>} ActFactory
 */

function restoreFocus(focusKey) {
  const doc = globalThis.document;
  if (!doc) return;
  const target =
    doc.querySelector('[data-autofocus]') ??
    (focusKey == null
      ? null
      : [...doc.querySelectorAll('[data-focus-key]')].find(element => element.dataset.focusKey === focusKey));
  target?.focus({ preventScroll: true });
}

/** @param {Partial<Record<Route['act'], ActFactory>>} factories */
export function createActSwitcher(factories) {
  let current = null;
  let pending = null;

  function disposeCurrent() {
    const outgoing = current;
    current = null;
    outgoing?.act.dispose();
  }

  function schedule(run, focusKey) {
    const previous = pending;
    const controller = new AbortController();
    const operation = { controller, focusKey, done: null };
    // Wait for the aborted operation to finish restoring the shared stage before using it again.
    const ready = previous ? previous.done.catch(() => {}) : Promise.resolve();
    operation.done = ready
      .then(() => run(controller.signal))
      .finally(() => {
        if (pending === operation) pending = null;
      });
    pending = operation;
    previous?.controller.abort();
    return operation.done;
  }

  return {
    show(route, context) {
      const focusKey = globalThis.document?.activeElement?.dataset?.focusKey ?? pending?.focusKey;
      return schedule(async signal => {
        if (signal.aborted) return;
        const sameAct = current?.route.act === route.act && current.route.mission === route.mission;
        // A stageless act (the hub) has nothing to gain from the 3D arriving: keep it and its open dialogs.
        if (sameAct && (current.stage === context.stage || current.act.stageless)) {
          current.act.select?.(route);
          return;
        }
        try {
          // Attaching a stage is a remount of the same act, so it needs no exit animation.
          if (!sameAct && current?.act.leave) {
            await current.act.leave(route, { signal });
            if (signal.aborted) return;
          }
          disposeCurrent();
          if (signal.aborted) return;
          const act = await factories[route.act](context, route, { signal });
          if (signal.aborted) {
            // A factory can resolve just before the newer request aborts this continuation.
            act?.dispose();
            return;
          }
          if (!act) return;
          current = { act, route, stage: context.stage };
          restoreFocus(focusKey);
        } catch (error) {
          if (!signal.aborted || error?.name !== 'AbortError') throw error;
        }
      }, focusKey);
    },
    current: () => current?.route.act ?? null,
    dispose() {
      if (pending) return schedule(disposeCurrent);
      disposeCurrent();
    },
  };
}

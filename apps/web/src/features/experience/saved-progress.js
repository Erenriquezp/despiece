// The visitor's progress as the shell shows it: one place to read it and to hear that it changed (a
// mission finished here, a copy loaded, or another tab writing).
import { missionSummary } from '@despiece/assembly-core';

/** @param {import('@despiece/assembly-core').StoragePort} storage */
export function createSavedProgress(storage) {
  const listeners = new Set();
  const notify = () => listeners.forEach(listener => listener());
  window.addEventListener('storage', notify);
  return {
    summary: () => missionSummary(storage),
    /** Tell every listener that something was saved. */
    notify,
    /** @param {() => void} listener Returns the unsubscribe function. */
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

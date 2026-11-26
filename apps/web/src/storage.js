/** @type {import('@taller-moto/assembly-core').StoragePort} */
export const browserStorage = {
  // Resolve storage on access so the core can handle a blocked browser store.
  getItem: key => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
};

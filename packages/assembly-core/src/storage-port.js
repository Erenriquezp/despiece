/**
 * @typedef {{
 *   getItem: (key: string) => string | null,
 *   setItem: (key: string, value: string) => void,
 * }} StoragePort
 */

/**
 * @param {Iterable<readonly [string, string]>} [entries]
 * @returns {StoragePort}
 */
export function createMemoryStorage(entries) {
  const values = new Map(entries);
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

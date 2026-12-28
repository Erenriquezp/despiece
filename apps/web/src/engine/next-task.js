/** Let the page answer the visitor before going on with a long piece of work. */
export const nextTask = () =>
  globalThis.scheduler?.yield ? scheduler.yield() : new Promise(resolve => setTimeout(resolve));

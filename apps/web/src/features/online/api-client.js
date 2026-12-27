// Requests to our own API. It may be missing, slow or broken: callers get an answer or an ApiError, and
// the experience never waits for either.
const TIMEOUT = 6000;

export class ApiError extends Error {
  /** @param {string} message @param {boolean} retry would the same request make sense later? */
  constructor(message, retry) {
    super(message);
    this.retry = retry;
  }
}

/** @param {{ base?: string, request?: typeof fetch, timeout?: number }} [options] */
export function createApiClient({ base = '/api', request = (...args) => fetch(...args), timeout = TIMEOUT } = {}) {
  /**
   * @param {string} path
   * @param {{ safeParse(value: unknown): { success: boolean, data?: any } }} schema of the answer
   * @param {object} [body] sent as JSON with POST; without it, a GET
   */
  return async function call(path, schema, body) {
    let response;
    let value;
    try {
      response = await request(`${base}${path}`, {
        signal: AbortSignal.timeout(timeout),
        ...(body && {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      });
      if (response.ok) value = await response.json();
    } catch (error) {
      throw new ApiError(String(error), true);
    }
    // 408 and 429 pass; any other 4xx will be refused again.
    if (!response.ok)
      throw new ApiError(`HTTP ${response.status}`, response.status >= 500 || [408, 429].includes(response.status));
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new ApiError('Unexpected answer', true);
    return parsed.data;
  };
}

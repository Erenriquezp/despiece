import worker from '../src/index.js';
import { testEnv } from './setup.js';

let visitor = 0;
/** Each call comes from its own address unless one is given, so tests do not share the rate limit. */
export function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const request = new Request(`https://despiece.test/api${path}`, {
    method,
    headers: {
      'CF-Connecting-IP': `10.0.0.${(visitor += 1)}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  return worker.fetch(request as Parameters<typeof worker.fetch>[0], testEnv, {} as ExecutionContext);
}

export const rows = async <T>(sql: string) => (await testEnv.DB.prepare(sql).all<T>()).results;

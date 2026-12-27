import type { Context } from 'hono';

interface Schema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

/** The request's JSON if it matches the contract, or null. */
export async function readBody<T>(c: Context, schema: Schema<T>): Promise<T | null> {
  let value: unknown;
  try {
    value = await c.req.json();
  } catch {
    return null;
  }
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

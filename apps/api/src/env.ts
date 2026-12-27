/** What wrangler.jsonc gives the Worker. */
export interface Env {
  DB: D1Database;
  WRITES: RateLimit;
}
export type AppEnv = { Bindings: Env };

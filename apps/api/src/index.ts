// The Worker: the API under /api, and a daily clean-up. Cloudflare serves the web itself before
// this code runs (wrangler.jsonc).
import { createApp } from './app.js';
import type { Env } from './env.js';
import { deleteUnusedShares } from './shares.js';

const app = createApp();

export default {
  fetch: app.fetch,
  async scheduled(controller, env) {
    await deleteUnusedShares(env.DB, controller.scheduledTime);
  },
} satisfies ExportedHandler<Env>;

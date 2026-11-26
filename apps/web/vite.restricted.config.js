import { mergeConfig } from 'vite';
import config from './vite.config.js';

// Optional path for restricted environments: this project uses native JS modules.
// Keep the normal development pipeline unchanged on unrestricted machines.
// Inherit the app and workspace package filesystem allowlist from the base config.
export default mergeConfig(config, {
  esbuild: false,
  optimizeDeps: { noDiscovery: true, include: [] },
});

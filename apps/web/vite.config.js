import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { catalogFacts } from './vite-catalog-facts.js';
import { spaFallback } from './vite-spa-fallback.js';

export default defineConfig({
  // Absolute base: the shell's nested routes (/explorar/motor) would break relative asset URLs (ADR 0008).
  base: '/',
  plugins: [spaFallback(), catalogFacts()],
  server: {
    fs: {
      allow: [fileURLToPath(new URL('.', import.meta.url)), fileURLToPath(new URL('../../packages/', import.meta.url))],
    },
  },
  build: {
    // The separately cached Three.js chunk is about 640 kB minified.
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/[/\\]node_modules[/\\]three[/\\]/.test(id)) return 'three';
        },
      },
      input: {
        experiencia: fileURLToPath(new URL('index.html', import.meta.url)),
        lookdev: fileURLToPath(new URL('lookdev.html', import.meta.url)),
      },
    },
  },
});

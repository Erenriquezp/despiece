import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  base: './',
  server: {
    fs: {
      allow: [
        fileURLToPath(new URL('.', import.meta.url)),
        fileURLToPath(new URL('../../packages/', import.meta.url)),
      ],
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
        rueda: fileURLToPath(new URL('index.html', import.meta.url)),
        transmision: fileURLToPath(new URL('transmision.html', import.meta.url)),
        taller: fileURLToPath(new URL('taller.html', import.meta.url)),
        suspension: fileURLToPath(new URL('suspension.html', import.meta.url)),
        evaluacion: fileURLToPath(new URL('evaluacion.html', import.meta.url)),
        moto: fileURLToPath(new URL('moto.html', import.meta.url)),
      },
    },
  },
});

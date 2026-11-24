import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  base: './',
  resolve: { preserveSymlinks: true },
  server: { fs: { allow: [fileURLToPath(new URL('.', import.meta.url))] } },
  build: {
    rollupOptions: {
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

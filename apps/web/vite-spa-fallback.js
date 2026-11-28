// Serves the experience shell for its client-side routes in `vite dev` and `vite preview`, mirroring
// public/_redirects on the static host (ADR 0008).
const SHELL_ROUTE = /^\/explorar(?:\/[^/?#]*)?\/?(?:[?#].*)?$/;

export function isShellRoute(url) {
  return SHELL_ROUTE.test(url);
}

function rewrite(request, _response, next) {
  if (request.method === 'GET' && isShellRoute(request.url)) request.url = '/index.html';
  next();
}

export function spaFallback() {
  return {
    name: 'taller-moto:spa-fallback',
    configureServer(server) {
      server.middlewares.use(rewrite);
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewrite);
    },
  };
}

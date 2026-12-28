// Serves the experience shell for its client-side routes in `vite dev` and `vite preview`, as the
// Worker does in production (ADR 0008).
const SHELL_ROUTE = /^\/(?:explorar(?:\/[^/?#]*)?|taller(?:\/[^/?#]+)?|showroom|v\/[^/?#]*)\/?(?:[?#].*)?$/;
const RETIRED = {
  '/rueda.html': '/taller/rueda',
  '/taller.html': '/taller',
  '/transmision.html': '/taller/transmision',
  '/suspension.html': '/taller/suspension',
  '/evaluacion.html': '/taller',
};

export function isShellRoute(url) {
  return SHELL_ROUTE.test(url);
}

/** Where a retired page now lives (301, as public/_redirects does), or null. */
export function retiredPageRedirect(url) {
  return RETIRED[url.split(/[?#]/)[0]] ?? null;
}

function rewrite(request, response, next) {
  const moved = request.method === 'GET' && retiredPageRedirect(request.url);
  if (moved) {
    response.statusCode = 301;
    response.setHeader('Location', moved);
    response.end();
    return;
  }
  if (request.method === 'GET' && isShellRoute(request.url)) request.url = '/index.html';
  // A page of its own, not the shell's.
  if (request.method === 'GET' && /^\/memoria\/?(?:[?#].*)?$/.test(request.url)) request.url = '/memoria.html';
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

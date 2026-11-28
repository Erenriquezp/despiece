// Experience shell entry (ADR 0004, ADR 0008). Task 1 of the shell plan: routing and legacy
// redirects only; the stage and the acts arrive in Tasks 7–10.
import { parseRoute } from '../domain/router.js';

const route = parseRoute(location.pathname, location.search);
if ('redirect' in route) location.replace(route.redirect);

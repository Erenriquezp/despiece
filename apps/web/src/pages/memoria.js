// The Memoria page: how Despiece is made. Static HTML; without this script only the pictures and the
// table stay still.
import { createApiClient } from '../features/online/api-client.js';
import { followSections } from '../features/memoria/current-section.js';
import { showFailures } from '../features/memoria/failure-table.js';

followSections([...document.querySelectorAll('main > section')]);
showFailures(document.querySelector('.failures'), async () =>
  createApiClient()('/events', (await import('@despiece/contracts')).StepSummary),
);

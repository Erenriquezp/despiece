// «En qué paso se falla más»: a table whose middle column is drawn as bars.
import { failureRates } from '../../domain/failure-rates.js';

function element(tag, text = '', attributes = {}) {
  const node = document.createElement(tag);
  node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

function tableOf(rates) {
  const table = element('table', '', { 'aria-labelledby': 'fallos' });
  const head = table.createTHead().insertRow();
  for (const title of ['Paso', 'Fallos de cada 100', 'Intentos']) head.append(element('th', title, { scope: 'col' }));
  const body = table.createTBody();
  for (const { label, mission, percent, share, attempts } of rates) {
    const row = body.insertRow();
    const step = element('th', label, { scope: 'row' });
    step.append(element('small', mission));
    const failure = element('span', String(percent), { class: 'failure' });
    failure.style.setProperty('--share', String(share));
    row.append(step);
    row.insertCell().append(failure);
    row.insertCell().textContent = attempts.toLocaleString('es');
  }
  return table;
}

/** @param {HTMLElement} place @param {() => Promise<{ steps: object[] }>} ask the API's summary */
export async function showFailures(place, ask) {
  try {
    const rates = failureRates((await ask()).steps);
    place.replaceChildren(
      rates.length
        ? tableOf(rates)
        : element('p', 'Todavía hay pocas partidas. Un paso aparece aquí cuando suma 20 intentos.'),
    );
  } catch {
    place.replaceChildren(element('p', 'Los datos no están disponibles ahora. Recarga la página para intentarlo.'));
  }
}

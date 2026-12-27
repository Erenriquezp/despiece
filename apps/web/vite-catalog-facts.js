// Fills {{piezas}}, {{siguiente}} and {{sistemas}} in HTML entries from the hero catalog at build and dev time, so
// the headline is correct before any JavaScript runs and never drifts from the catalog.
import { readFileSync } from 'node:fs';

const CATALOG = new URL('./assets/runtime/hero-parts.json', import.meta.url);

export function fillCatalogFacts(html, catalog) {
  const facts = {
    piezas: catalog.parts.length,
    siguiente: catalog.parts.length + 1, // the visitor: «La 400 eres tú.»
    // A declared system with no parts (the pipeline's 'sin-asignar') is not shown to visitors.
    sistemas: new Set(catalog.parts.map(part => part.system)).size,
  };
  return html.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in facts)) throw new Error(`Unknown catalog placeholder {{${key}}}`);
    return String(facts[key]);
  });
}

export function catalogFacts() {
  return {
    name: 'despiece:catalog-facts',
    transformIndexHtml(html) {
      return fillCatalogFacts(html, JSON.parse(readFileSync(CATALOG, 'utf8')));
    },
  };
}

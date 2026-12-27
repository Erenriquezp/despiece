# ADR 0009 — The product is called Despiece

- **Status:** Accepted
- **Date:** 2026-12-11

## Context

"Taller Moto" was a working title. It describes the subject but not the idea, and the published product needs a name of its own, with views that read as one family.

## Options

| Option | Idea | Against |
| --- | --- | --- |
| **Despiece** | The Spanish word for an exploded view and for a parts list: exactly what the opening does | Needs the tagline to say it is a motorcycle |
| Ralentí | The engine idling, waiting for you | Says nothing about taking things apart |
| Pieza 354 | The bike has 353 parts; the visitor is the next one | Ties the name to a number the catalog may change |

## Decision

The product is **Despiece**, with the third option's idea as its tagline: «353 piezas. La 354 eres tú.» The story ends on «La 354 eres tú.», and both numbers come from the part catalog at build time.

| Where | Name | Route |
| --- | --- | --- |
| Opening story | Portada | `/` |
| Explore by systems | Plano | `/explorar` |
| Mission hub | Banco | `/taller` |
| Final assembly | Cierre | `/taller/ensamblaje` |
| Showroom | Vitrina | `/showroom` |
| Case study (planned) | Memoria técnica | — |
| Interface system: bars, buttons, cards | Lámina | — |

## Consequences

- **Routes stay.** They are stable identifiers with redirects pointing at them, and renaming them gives visitors nothing.
- **Saved progress stays.** Storage keys keep the `taller-moto:` prefix and backups keep `format: 'taller-moto'`: both are contracts with players. A test pins the format.
- Workspace packages move to the `@despiece/` scope. Mission ids, module names and material names inside the GLBs do not change.
- Design documents and ADRs written before this date keep the old names.
- A quick web search found no app or game with this name. Trademarks and domains have not been checked.

## Amendment — 399 parts (2026-12-25)

The remodelled bike has 399 parts, so the tagline reads «399 piezas. La 400 eres tú.» and the bike wears the number 400. The rule is unchanged: both numbers come from the catalog at build time. The race number is modelled (`tools/asset-pipeline/blender/detail_parts.py`), so it must follow by hand if the count changes again.

## Amendment — clearer names for the views (2026-12-25)

«Plano», «Banco» and «Cierre» are workshop words: they fit the theme but do not tell a visitor what happens there. The three views are now named after what the visitor does. The decision table above is superseded in these rows:

| Where | Before | Now | Route (unchanged) |
| --- | --- | --- | --- |
| Explore by systems | Plano | **Explorar** | `/explorar` |
| Mission hub | Banco | **Armar** | `/taller` |
| Final assembly | Cierre | **Armado final** | `/taller/ensamblaje` |

Buttons follow the same words («Explorar la moto», «Armar esta parte», «Volver a Armar»), and the copy says *armar*, not *montar*. Vitrina and Portada keep their names. Routes, storage keys, mission ids and backups do not change.

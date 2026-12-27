# UI refresh — navbar, Explorar and Armar

- **Date:** 2026-12-25
- **Status:** approved by the owner from side-by-side mock-ups
- **Builds on:** [experience shell](2026-11-27-experience-shell-design.md) and [missions and showroom](2026-11-28-missions-showroom-design.md). Where they disagree about the interface, this document wins.

## Why

The interface worked but had grown one act at a time: names a newcomer could not guess, a hub of cards that said nothing about the bike, ten buttons at the bottom of the explorer with no link to the parts they named, and four floating boxes in every mission.

**Goals:** a visitor knows where they are, what each view is for and what to do next; the bike stays the protagonist; the same tasks work with mouse, touch and keyboard.
**Not goals:** new missions, a new 3D look, changes to routes or saved progress.

## Decisions

| Topic | Choice | Discarded |
| --- | --- | --- |
| Names | Explorar, Armar, Armado final ([ADR 0009](../adr/0009-product-name-and-view-names.md), last amendment) | keeping the workshop words |
| Navbar | three loose zones on the studio: brand, text tabs with a red underline, progress | one glass plate |
| Explorar, desktop | names around the bike with leader lines, like a drawing's callouts; a strip for the chosen system | a list in a side panel |
| Explorar, below 960 px | a sheet at the bottom with the ten systems | leader lines, which do not fit |
| Explorar, colour | the model's real finishes; a system takes its colour only when pointed at or chosen | the whole bike tinted |
| Armar | the bike in grey: each finished part recovers its finish; numbered pins and a strip of steps | cards |
| Typefaces | Schibsted Grotesk and Barlow Semi Condensed, self-hosted (SIL OFL) | `system-ui` |

## Behaviour

**Navbar and «Tu progreso».** The counter («2 de 4 armadas», with one arc per part) opens a panel with the state of each mission and the copy to download or load. It moved here from the hub because progress belongs to the whole site. The navbar stays hidden in the story until its last beat. A mission replaces it with its own bar.

**Explorar.** The slider goes from «Armada» to «Separada». Choosing a system closes the bike to about 35 % so the system reads in its place, and isolating it closes it to about 20 %; moving the slider keeps the chosen system. «Toda la moto», Escape and Back leave the system. The card's pieces light up in the model. The names take their columns for the view the camera is flying to, and again when the visitor finishes orbiting, so they never move under the pointer.

**Missions.** One bar (way back, mission, step, options) and one panel (what to do, the parts, «Colocar pieza»). Below 960 px the options fold behind one button and «Pista» stays at hand.

**Armar.** The pins and the steps lead to the same missions. The next step is the only filled button, but nothing is locked. A part finished since the last visit fades back into its finish; reduced motion skips the fade.

**Accessibility.** Colour never carries meaning alone. Touch targets are at least 44 px. Focus follows what replaced the focused control, and a page that has just loaded does not move the focus.

## Where it lives

- `domain/callouts.js` (columns for the names) and `domain/free-area.js` (the part of the screen the interface leaves free) are pure and unit-tested.
- `features/experience/`: `navbar.js`, `progress-panel.js`, `saved-progress.js`, `act-explore.js` with `callout-lines.js`, `system-card.js`, `separation.js` and `orbit-view.js`.
- `features/missions/`: `mission-head.js`, `hud.js` and `act-workshop.js`.
- `styles/`: `experience.css` holds what is shared; `explore.css`, `mission.css`, `workshop.css` and `showroom.css` hold one act each.

# Missions

Act 3 of the [experience](vision.md) ([missions design](design/2026-11-28-missions-showroom-design.md)). Since Phase 4a the **front wheel runs inside the shell** on the shared mission framework; transmission and suspension still run on their own pages (described further down) until the next plan migrates them.

## In the shell (`/taller`, `/taller/:mision`)

- **Hub** (`/taller`, `act-workshop.js`): one card per mission (pieces, steps, best record, done mark), the coming missions marked «Próximamente», and the progress backup. Missions without a shell presentation open their legacy page.
- **Mission act** (`act-mission.js`, one act for every mission, driven by its definition): the hero assembles, the rest dims, a 150 ms dip swaps the hero's parts for the bench **in place** (owner's choice); leaving plays it backwards. Reduced motion: a cut.
- **One interaction model:** pick a part (its chip, or the part itself), then drag it along its path (snaps from 88 %) or press «Colocar pieza». Guiado highlights the next part and shows a ghost at its target; Reto hides both until «Pista». A placement costs one attempt on every input path; a wrong one costs one in Reto only; only hints cost record points. Input is locked for 300 ms after each placement, so a double click places once.
- **Runs:** Guiado and Reto keep separate resumable runs; undo is unlimited and refunds nothing; the clock counts visible time only. Records (Reto only) rank fewer hints, then fewer attempts, then shorter time.
- **Saves:** `taller-moto:mision:rueda:{run:guiado,run:reto,modo,record}:v2`; legacy wheel saves migrate on first read and are never written. Completion stays on the legacy key.
- **Trimmed** with the move (missions design §2): the wheel's removal run, identification quiz, part catalog and explode slider.

## Legacy pages (until migrated)

## Shared mechanics

- **Modes:** *Guiado* shows the target ghost and next part; *Reto* hides them, counts placement attempts and hints. Changing mode starts a fresh run; each mode keeps its own save.
- **Records:** fewer hints first, then fewer attempts. Stored locally, exported with backups.
- **Persistence:** every confirmed step is saved; reload restores mode, step and counters. *Reiniciar nivel* starts over without losing the "completed" mark.
- **Accessibility:** every mission can be finished with buttons (*Acercar pieza*, *Separar pieza*, *Colocar pieza*); with the canvas focused, arrows rotate, + / − zoom, Home recentres.

## 01 · Front wheel — assembly and removal

Source: kit manual, step 70. Nodes: `neumatico`, `rin`, `eje`, `separador_izquierdo`, `separador_derecho`, `horquilla` (fixed base), `seguro`.

- Six steps. The active part keeps its orientation and travels along a guided path; it snaps from 88 % of the path, an early release returns it to its start. In step 5 tyre, rim, axle and spacers move together onto the fork.
- *Desmontar* runs the six steps in reverse.
- After assembly: spin test, part catalog (highlight, isolate, centre), exploded-view slider, and a six-question identification practice with isolated 3D parts.
- Known simplification: the manual adds the second fork leg after the wheel (step 71); here both legs are a fixed base.

## 02 · Transmission

Nodes: `pinon`, `corona`, `cadena` (32 meshes selected as one part), with `rueda_trasera`, `rin_trasero`, `soporte` as fixed references.

- Place sprocket → crown → chain, in order; out-of-order attempts are explained.
- **Test bench:** drive the sprocket at 15–120 rpm, pause, reverse. Crown, rim and tyre rotate at a ratio derived from the model's gear radii. A 1,091-triangle link is instanced 32× along a closed curve fitted to the original link centres (kinematic, link-tooth contact not verified).
- **Diagnosis practice:** three cases each hide one part and describe a symptom; identify and reinstall it, then verify on the bench. Score = cases solved first time.

## 03 · Suspension

Nodes: `resorte_izquierdo`, `resorte_derecho`, `pata_izquierda`, `pata_derecha`.

- Install one spring per leg, in any order; wrong leg rejected.
- **Compression bench:** shorten one or both springs up to 25 % along an axis computed from their geometry, top end fixed; a 2.6 s compress/release cycle. A geometric demonstration, not a physics model.

## Whole-bike viewer and evaluation

- `moto.html`: assembled bike, hotspots and a list to focus the front wheel, transmission or suspension and jump into their mission; falls back to a studio render if WebGL fails.
- `evaluacion.html`: six questions across the three systems, answered by picking in 3D or with buttons; best score shown in the workshop and included in backups.

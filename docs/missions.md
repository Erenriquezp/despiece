# Missions (current prototype)

How each existing activity behaves today. They become Act 3 of the [experience](vision.md) in Phase 4.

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

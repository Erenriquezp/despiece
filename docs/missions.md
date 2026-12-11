# Missions

Act 3 of the [experience](vision.md) ([missions design](design/2026-11-28-missions-showroom-design.md)). Since Phase 4b the **three bench missions run inside the shell** on the shared mission framework: front wheel (Phase 4a), transmission and suspension (Phase 4b). The old mission pages redirect into the shell.

## In the shell (`/taller`, `/taller/:mision`)

- **Hub** (`/taller`, `act-workshop.js`): one card per mission (pieces, steps, best record, done mark), the coming missions marked «Próximamente», and the progress backup.
- **Mission act** (`act-mission.js`, one act for every mission, driven by its definition and its presentation in `presentations.js`): the hero assembles, everything but the mission's systems dims, a 150 ms dip swaps the hero's parts for the bench **in place** (owner's choice); leaving plays it backwards. Reduced motion: a cut.
- **One interaction model:** pick a part (its chip, or the part itself), then drag it along its path (snaps from 88 %) or press «Colocar pieza». Guiado highlights the next part and shows a ghost at its target; Reto hides both until «Pista». A placement costs one attempt on every input path; a wrong one costs one in Reto only; only hints cost record points. Input is locked for 300 ms after each placement, so a double click places once.
- **Target choice:** a move with several targets (suspension: either leg) makes the target explicit on every input path. «Colocar pieza» becomes «Colocar en pata izquierda / derecha»; tapping a leg with a spring selected places it there on release (a press that moves more than 8 px, or that a second finger joins, is an orbit or a pinch and costs nothing); a drag follows the path to the leg the pointer heads to and is scored where it is let go. The wrong leg is refused with «Ese no es su sitio.» and the spring travels back.
- **Runs:** Guiado and Reto keep separate resumable runs; undo is unlimited and refunds nothing; the clock counts visible time only. Records (Reto only) rank fewer hints, then fewer attempts, then shorter time.
- **Saves:** `taller-moto:mision:<id>:{run:guiado,run:reto,modo,record}:v2` for `rueda`, `transmision` and `suspension`. Legacy saves migrate on first read and are never written or deleted; completion stays on the legacy keys. Backups keep accepting v1 files and Phase 4a v2 files that have no transmission or suspension entry; complementary legacy spring saves merge into both springs.
- **Done card:** the run's attempts, hints and time, the mission's reward, and «Siguiente misión» (wheel → transmission → suspension → hub), which never reloads the document.
- **Trimmed** with the move (missions design §2): the wheel's removal run, identification quiz, part catalog and explode slider; the transmission's diagnosis cases and the bench's trace markers; the evaluation page.

## The three missions

| Mission | Bench nodes | Moves | Reward |
| --- | --- | --- | --- |
| Rueda delantera | `neumatico`, `rin`, `eje`, `separador_izquierdo`, `separador_derecho`, `seguro`, `horquilla` (fixed) | six steps in order; step 5 moves tyre, rim, axle and spacers together onto the fork | **Spin test**: tyre and rim turn about the axle |
| Transmisión | `pinon`, `corona`, `cadena`, with `rueda_trasera`, `rin_trasero`, `soporte` fixed | piñón → corona → cadena | **Drive bench** |
| Suspensión | `resorte_izquierdo`, `resorte_derecho`, `pata_izquierda`, `pata_derecha` (fixed) | each spring on its own leg, in either order | **Compression bench** |

- **Drive bench** (`drive-reward.js`): «Velocidad del piñón» 15–120 rpm, readouts for pinion and wheel rpm, start / pause, «Invertir sentido». Crown, rim and tyre turn at the ratio of the model's gear radii, each about its own centre and the shafts' measured axis (tilted about 9.7° from the bench's Z; `drive-axis.test.js` checks it against every rotor's geometry). While it runs the static chain hides and a 1,091-triangle link runs 32× along a closed curve fitted to the original link centres (kinematic, link-tooth contact not verified). The links carry their previous matrices so TRAA keeps exact motion vectors (`engine/stage/moving-instances.js`).
- **Compression bench** (`compression-reward.js`): «Izquierdo / Derecho / Ambos», «Acortamiento» up to 25 % along an axis computed from the spring's geometry (top end fixed), a 2 s «Reproducir ciclo», «Liberar resortes». A geometric demonstration, not a physics model.
- Rewards start only on a press. Undo, Reiniciar, a mode switch and leaving the mission stop them and return the bench to rest. While the mission leaves, its controls are inert and a drag or placement in progress is dropped without being saved (a placement counts when the part arrives, also a refused one); a cancelled exit restores them, orbit included, and applies a slider moved meanwhile.
- Known simplification (wheel): the manual adds the second fork leg after the wheel (step 71); here both legs are a fixed base.

## Retired pages

`rueda.html` (and `?nivel=`), `taller.html`, `transmision.html`, `suspension.html` and `evaluacion.html` answer with a 301 to their shell route (`/taller` for the last one) in `public/_redirects`, `vite dev` and `vite preview` (ADR 0008). The old evaluation score is still kept in backups but no longer shown.

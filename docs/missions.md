# Missions

Act 3 of the [experience](vision.md) ([missions design](design/2026-11-28-missions-showroom-design.md)). **Four missions run inside the shell** on the shared mission framework: three on a bench (front wheel, Phase 4a; transmission and suspension, Phase 4b) and the **final assembly, «Armado final», on the hero itself** (Phase 4c). The old mission pages redirect into the shell.

## In the shell (`/taller`, `/taller/:mision`)

- **Hub, «Armar»** (`/taller`, `act-workshop.js`): the bike in grey, where each finished part recovers its finish, with numbered pins on it and a strip of steps (pieces, steps, state) that ends in the showroom («Vitrina», [showroom.md](showroom.md)). Nothing is locked. The progress backup lives in the navbar's «Tu progreso» ([UI refresh](design/2026-12-25-ui-refresh-design.md)).
- **Mission act** (`act-mission.js`, one act for every mission, driven by its definition and its presentation in `presentations.js`): the hero assembles, everything but the mission's systems dims, a 150 ms dip swaps the hero's parts for the bench **in place** (owner's choice); leaving plays it backwards. Reduced motion: a cut. The final assembly has no bench and no dip: the bike gathers and its blocks spread.
- **One interaction model:** pick a part (its chip, or the part itself), then drag it along its path (snaps from 88 %) or press «Colocar pieza». Guiado highlights the next part and shows a ghost at its target; Reto hides both until «Pista». A placement costs one attempt on every input path; a wrong one costs one in Reto only; only hints cost record points. Input is locked for 300 ms after each placement, so a double click places once.
- **Target choice:** a move with several targets (suspension: either leg) makes the target explicit on every input path. «Colocar pieza» becomes «Colocar en pata izquierda / derecha»; tapping a leg with a spring selected places it there on release (a press that moves more than 8 px, or that a second finger joins, is an orbit or a pinch and costs nothing); a drag follows the path to the leg the pointer heads to and is scored where it is let go. The wrong leg is refused with «Ese no es su sitio.» and the spring travels back.
- **Runs:** Guiado and Reto keep separate resumable runs; undo is unlimited and refunds nothing; the clock counts visible time only. Records (Reto only) rank fewer hints, then fewer attempts, then shorter time.
- **Saves:** `taller-moto:mision:<id>:{run:guiado,run:reto,modo,record}:v2` for `rueda`, `transmision`, `suspension` and `ensamblaje`. Legacy saves migrate on first read and are never written or deleted; completion stays on the legacy keys. Backups keep accepting v1 files and Phase 4a v2 files that have no transmission or suspension entry; complementary legacy spring saves merge into both springs. The final assembly has no legacy entry, so its backup entry carries its own optional `completed` flag; a backup without it imports as not done and never clears a local mark.
- **Done card:** the run's attempts, hints and time, the mission's reward, and «Siguiente misión» (wheel → transmission → suspension → final assembly → hub), which never reloads the document.
- **HUD:** the mission's bar (`mission-head.js`) replaces the navbar: way back, mission, step and options, folded behind one button below 960 px. The panel at the bottom holds the step, the part chips and «Colocar pieza», and publishes its height as `--bar-height`; the message sits on top of it, and the final assembly's camera fits the blocks to what is left of the screen.
- **Sound and vibration** ([design](design/2026-12-27-sound-haptics-accessibility-design.md)): off until the visitor presses «Sonido» in the options. Taking, placing and refusing a part and finishing each have a sound; the wheel spin and the drive bench sound while they run. Phones that can vibrate do so on a placed part, a refusal and the end.
- **Trimmed** with the move (missions design §2): the wheel's removal run, identification quiz, part catalog and explode slider; the transmission's diagnosis cases and the bench's trace markers; the evaluation page.

## The bench missions

| Mission | Bench nodes | Moves | Reward |
| --- | --- | --- | --- |
| Rueda delantera | `neumatico`, `rin`, `eje`, `separador_izquierdo`, `separador_derecho`, `seguro`, `horquilla` (fixed) | six steps in order; step 5 moves tyre, rim, axle and spacers together onto the fork | **Spin test**: tyre and rim turn about the axle |
| Transmisión | `pinon`, `corona`, `cadena`, with `rueda_trasera`, `rin_trasero`, `soporte` fixed | piñón → corona → cadena | **Drive bench** |
| Suspensión | `resorte_izquierdo`, `resorte_derecho`, `pata_izquierda`, `pata_derecha` (fixed) | each spring on its own leg, in either order | **Compression bench** |

- **Drive bench** (`drive-reward.js`): «Velocidad del piñón» 15–120 rpm, readouts for pinion and wheel rpm, start / pause, «Invertir sentido». Crown, rim and tyre turn at the ratio of the model's gear radii, each about its own centre and the shafts' measured axis (tilted about 9.7° from the bench's Z; `drive-axis.test.js` checks it against every rotor's geometry). While it runs the static chain hides and a 1,091-triangle link runs 32× along a closed curve fitted to the original link centres (kinematic, link-tooth contact not verified). The links carry their previous matrices so TRAA keeps exact motion vectors (`engine/stage/moving-instances.js`).
- **Compression bench** (`compression-reward.js`): «Izquierdo / Derecho / Ambos», «Acortamiento» up to 25 % along an axis computed from the spring's geometry (top end fixed), a 2 s «Reproducir ciclo», «Liberar resortes». A geometric demonstration, not a physics model.
- Rewards start only on a press. Undo, Reiniciar, a mode switch and leaving the mission stop them and return the bench to rest. While the mission leaves, its controls are inert and a drag or placement in progress is dropped without being saved (a placement counts when the part arrives, also a refused one); a cancelled exit restores them, orbit included, and applies a slider moved meanwhile.
- Known simplification (wheel): the manual adds the second fork leg after the wheel (step 71); here both legs are a fixed base.

## Armado final, the final assembly (`/taller/ensamblaje`)

The frame (83 parts) stands assembled and seven blocks wait around it, the bodywork hanging above (owner's layout B). `domain/final-assembly.js` holds everything as data: the blocks, two layouts (wide, and tall below an aspect of 0.8), the insertion paths and the parts that receive each block.

| Block | Parts | Needs |
| --- | --- | --- |
| Dirección y frontal | 98 | — |
| Rueda delantera | 8 | dirección |
| Motor | 75 | — |
| Rueda y suspensión trasera | 20 | — |
| Transmisión | 10 | motor, trasera |
| Escape | 8 | motor |
| Carrocería | 51 | rueda, transmisión, escape |

- **Blocks follow contact, not the catalog's systems:** 65 parts travel with the block they touch, because whole systems left pieces floating in the air. Explore keeps the original systems.
- **Any order the prerequisites allow.** In Guiado a block tried too early names one that is really missing for it and can go in now; in Reto the refusal costs an attempt and names nothing.
- **Target:** the receiving parts pulse three times and stay tinted (the merged meshes cannot sort transparency per part), and a dotted line draws the way in.
- The bike is solid: a press on the frame or on a placed block is an orbit and costs nothing. Turning the screen switches the layout, drops a drag in progress and keeps what is placed.
- When finished, the camera frames the whole bike above the done card. Its main action, «Ver en la Vitrina», leads to the [showroom](showroom.md).

## Retired pages

`rueda.html` (and `?nivel=`), `taller.html`, `transmision.html`, `suspension.html` and `evaluacion.html` answer with a 301 to their shell route (`/taller` for the last one) in `public/_redirects`, `vite dev` and `vite preview` (ADR 0008). The old evaluation score is still kept in backups but no longer shown.

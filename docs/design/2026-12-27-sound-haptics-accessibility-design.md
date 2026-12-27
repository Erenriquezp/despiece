# Sound, haptics and accessibility pass

- **Date:** 2026-12-27
- **Status:** direction chosen by the owner (option C); waiting for the owner to listen to the result
- **Builds on:** [missions and showroom](2026-11-28-missions-showroom-design.md) §9 and the [UI refresh](2026-12-25-ui-refresh-design.md).

## Decisions

| Topic | Choice | Discarded |
| --- | --- | --- |
| Character | **C, a mix:** the build sounds like a kit (plastic clips, a ratchet); «Arrancar» brings an engine to life over the model's little motor and its chain | A, only the scale model: less of a finale. B, only a real motorcycle: at odds with a kit whose wheels turn at 63 rpm |
| Source | Web Audio, computed in the browser | sound files (download, licences), an audio library |
| Default | off, remembered, never before a gesture | on: a recruiter may open the link in an office |
| Where the switch is | every mission's options, next to «Arrancar», and the navbar above 600 px | only the navbar, which missions replace and where nobody would find it |
| Vibration | a short pulse on a placed part, a refusal and the end of a mission; not tied to the sound switch; none with reduced motion or where unsupported (iOS) | a second switch |

## Behaviour

- **Cues:** taking a part or undoing, a part going home (two clicks; the blocks of «Armado final» land heavier), a refusal, a finished mission.
- **Running sounds:** the front wheel's spin, the drive bench and the showroom. The chain ticks once per link that passes the pinion (13.5 a second at 90 rpm), booked on the audio clock so slow frames do not break the rhythm. The engine turns over for 0.6 s, catches, revs once, idles, and dies away with the wheels. Its rhythm is a 90° V-twin's; it is a stylised sound, not a recording of this bike.
- The switch can change while something runs. A hidden tab is silent. The compression bench has no sound.
- The switch confirms itself with a click.

## Accessibility findings and fixes

| Finding | Fix |
| --- | --- |
| No main landmark outside the story; the 3D view outside any landmark | One `<main>` holds the stage and every act |
| All the views shared one page title | A title per view (`domain/view-title.js`) |
| Missions had no level-one heading | The mission's name is it |
| The next step was not announced after placing a part | The step and the brief are live regions |
| «Pausar giro, pressed»: words and state said opposite things | Buttons whose words change no longer carry `aria-pressed` |
| The counter's accessible name did not contain its visible text | It does |
| The brand link scrolled smoothly with reduced motion | It jumps |

**Known limits.** The camera cannot be orbited with the keyboard (systems, missions and photo framings can all be reached with it). Automated checks cannot judge contrast over the 3D and the glass panels. No pass with a real screen reader has been done yet.

## Where it lives

- `domain/engine-sound.js` (the engine over time) and `linksPerSecond` in `features/missions/chain.js` are pure and unit-tested.
- `features/audio/`: `sound.js` (switch, memory, gesture, visibility, vibration), `audio-engine.js` (context, limiter), `samples.js`, `cues.js`, `running-voice.js` and `sound-toggle.js`.
- `taller-moto:sonido:v1` holds `on` or `off`. It belongs to the device, so the progress copy does not carry it.

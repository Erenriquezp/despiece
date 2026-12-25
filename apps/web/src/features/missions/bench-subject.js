// A mission played on its bench GLB (missions design §5): the bench stands in for the hero's own parts,
// swapped under a short dip, and the target of a move shows as a ghost.
import { Box3, MeshBasicNodeMaterial, Vector3 } from 'three/webgpu';
import { missionPose } from '@despiece/assembly-core';
import { BENCHES, builtFit } from '../../domain/bench-crosswalk.js';
import { fitView } from '../../domain/framing.js';
import { SYSTEM_CONTENT, SYSTEM_ORDER } from '../../domain/systems-content.js';
import { VIEW_DIRECTION } from '../experience/act-intro.js';
import { createSystemTinter } from '../experience/system-tints.js';
import { loadBench } from './bench.js';
import { abortable, createVeil, enterBench, leaveBench } from './hand-over.js';

/** @typedef {{ move: string, amount: number, offer?: string }} ActiveMove */
/** @typedef {{ position: number[], target: number[], distance: number, size: number }} SubjectView */
/**
 * What a mission moves on stage: a bench GLB (this file) or blocks of the hero (hero-subject.js). The
 * act owns the run, the HUD, the input and the camera; the subject owns what is on screen.
 * @typedef {{
 *   names: string[],
 *   bench: object | null,
 *   solid: boolean,
 *   pose(done: string[], active?: ActiveMove | null): Record<string, number[]>,
 *   setPose(pose: Record<string, number[]>): void,
 *   centreOf(name: string, offset?: number[]): Vector3,
 *   nodeAt(raycaster: import('three').Raycaster): string | null,
 *   path(move: string, done: string[], offer?: string): { at: number, point: Vector3 }[],
 *   view(camera: import('three').PerspectiveCamera, moment: 'entry' | 'play' | 'finished',
 *     coveredBottom?: number): SubjectView,
 *   showTarget(move: string | null, done: string[]): void,
 *   targetCentre(): Vector3 | null,
 *   resize(aspect: number): boolean,
 *   enter(options: { signal: AbortSignal }): Promise<void>,
 *   leave(options: { signal: AbortSignal }): Promise<boolean>,
 *   dispose(): void,
 * }} MissionSubject
 */

const DIMMED = 0.75;
const ENTRY_MARGIN = 1.6;
const PLAY_MARGIN = 1.08;

/**
 * Loads the bench before touching the stage, so a failed or aborted load leaves nothing to undo.
 * @param {object} context  see pages/experience.js
 * @param {{ def: object, presentation: { asset: string, lit: readonly string[] }, signal: AbortSignal,
 *   load?: typeof loadBench, veil?: ReturnType<typeof createVeil> }} options
 * @returns {Promise<MissionSubject>}
 */
export async function createBenchSubject(
  context,
  { def, presentation, signal, load = loadBench, veil = createVeil() },
) {
  const { stage, hero, catalog, reducedMotion } = context;
  const { lift } = BENCHES[def.id];
  const fit = builtFit(BENCHES[def.id]);
  const { explodeFrom = 0 } = context;
  hero.setExplode(explodeFrom); // as the last act showed it, until the bench has loaded
  let bench;
  try {
    // A newer navigation must not wait for a slow download; a late bench is released on arrival.
    bench = await abortable(load(presentation.asset, { fit, catalog }), signal, late => late.dispose());
  } catch (error) {
    veil.dispose();
    throw error;
  }
  const moveOf = id => def.moves.find(move => move.id === id);
  const everyMove = def.moves.map(move => move.id);

  const tinter = createSystemTinter(hero, catalog, SYSTEM_ORDER, SYSTEM_CONTENT);
  for (const system of SYSTEM_ORDER) tinter.set(system, 'backdrop', presentation.lit.includes(system) ? 0 : DIMMED);

  const lifted = lift.map(partId => catalog.byId.get(partId).index);
  let removeBench = null;
  const showBench = () => {
    hero.setHidden(lifted, true);
    removeBench ??= stage.addContent(bench.root);
  };
  const hideBench = () => {
    hero.setHidden(lifted, false);
    removeBench?.();
    removeBench = null;
  };

  /** The pose of a run; an offered target other than the move's own shifts the path toward it. */
  function pose(done, active = null) {
    const result = missionPose(def, done, active && { move: active.move, amount: active.amount });
    const move = active && moveOf(active.move);
    if (!move || !active.offer || move.target === undefined || active.offer === move.target) return result;
    const shift = bench.restOf(active.offer).sub(bench.restOf(move.target)).multiplyScalar(active.amount);
    for (const name of move.parts) {
      const [x, y, z] = result[name] ?? [0, 0, 0];
      result[name] = [x + shift.x, y + shift.y, z + shift.z];
    }
    return result;
  }

  let posed = pose(everyMove);
  function setPose(next) {
    posed = next;
    bench.setPose(next);
  }

  // Ghost of a move at its target, built the first time one is asked for.
  let ghostMaterial = null;
  const ghosts = new Map();
  function buildGhosts() {
    ghostMaterial = new MeshBasicNodeMaterial({
      color: '#2f7fc1',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    for (const move of def.moves) {
      const copies = move.parts.map(name => {
        const original = bench.nodeObject(name);
        const copy = original.clone();
        copy.traverse(object => {
          if (object.isMesh) {
            object.material = ghostMaterial;
            object.castShadow = object.receiveShadow = false;
          }
        });
        copy.visible = false;
        original.parent.add(copy);
        return { copy, name };
      });
      ghosts.set(move.id, copies);
    }
  }

  return {
    names: bench.names,
    bench,
    solid: false, // rims and tyres are rings: a hit behind them still grabs the part near the pointer
    pose,
    setPose,
    centreOf: (name, offset) => bench.centreOf(name, offset),
    nodeAt(raycaster) {
      const hit = raycaster.intersectObjects(bench.meshes, false)[0];
      return hit ? bench.nodeOf(hit.object) : null;
    },
    path(moveId, done, offer) {
      const [name] = moveOf(moveId).parts;
      return [0, 1].map(at => ({
        at,
        point: bench.centreOf(name, pose(done, { move: moveId, amount: at, offer })[name]),
      }));
    },
    view(camera, moment) {
      // While playing, frame every part at its start, so the whole mission fits the screen.
      const shown = posed;
      bench.setPose(pose(moment === 'play' ? [] : everyMove));
      const box = bench.bounds();
      bench.setPose(shown);
      const view = fitView([...box.min.toArray(), ...box.max.toArray()], {
        fovDeg: camera.fov,
        aspect: camera.aspect,
        direction: VIEW_DIRECTION,
        margin: moment === 'play' ? PLAY_MARGIN : ENTRY_MARGIN,
      });
      return { ...view, size: box.getSize(new Vector3()).length() };
    },
    // The ghost stands where the move lands on this step (the wheel's parts travel on together later).
    showTarget(moveId, done) {
      if (moveId && !ghostMaterial) buildGhosts();
      const landing = moveId ? missionPose(def, done, { move: moveId, amount: 1 }) : {};
      for (const [id, copies] of ghosts)
        for (const { copy, name } of copies) {
          copy.visible = id === moveId;
          if (copy.visible) copy.position.copy(bench.restOf(name)).add(new Vector3(...(landing[name] ?? [0, 0, 0])));
        }
      stage.request();
    },
    targetCentre() {
      for (const copies of ghosts.values())
        for (const { copy } of copies) if (copy.visible) return new Box3().setFromObject(copy).getCenter(new Vector3());
      return null;
    },
    resize: () => false, // one layout for every screen
    enter: ({ signal: entering }) =>
      enterBench({ stage, hero, explodeFrom, reducedMotion, veil, showBench, hideBench, signal: entering }),
    leave: ({ signal: leaving }) => leaveBench({ stage, reducedMotion, veil, hideBench, showBench, signal: leaving }),
    dispose() {
      for (const copies of ghosts.values()) for (const { copy } of copies) copy.removeFromParent();
      ghosts.clear();
      ghostMaterial?.dispose();
      hideBench();
      veil.dispose();
      bench.dispose();
    },
  };
}

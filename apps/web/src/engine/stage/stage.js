// The one persistent stage of the experience shell (ADR 0004): renderer, studio, post-processing,
// quality tiers and the spring camera rig, rendered on demand. Acts subscribe per-frame callbacks.
import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { createRenderer } from '../render/renderer.js';
import { createPostPipeline } from '../render/post-pipeline.js';
import { createStudioEnvironment } from '../render/studio.js';
import { createTierController, effectivePixelRatio, initialTier, tierSettings } from '../render/quality-tiers.js';
import { createCameraRig } from './camera-rig.js';
import { createStudioScene } from './studio-scene.js';

const MAX_DT = 0.1; // seconds; a tab coming back from the background must not teleport springs

/**
 * @param {{ container: HTMLElement, canvasLabel: string, forceWebGL?: boolean, tier?: string | null }} options
 */
export async function createStage({ container, canvasLabel, forceWebGL = false, tier: forcedTier = null }) {
  const { renderer, backend } = await createRenderer({ canvas: undefined, forceWebGL });
  // Counters cover a whole frame (shadow, scene and post passes): the story shows them live.
  renderer.info.autoReset = false;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', canvasLabel);
  canvas.setAttribute('role', 'img');
  container.append(canvas);

  const camera = new PerspectiveCamera(38, 1, 0.01, 20);
  const rig = createCameraRig(camera);
  const frameCallbacks = new Set();
  const resizeCallbacks = new Set();
  const beforeRenderCallbacks = new Set();
  let tier =
    forcedTier ??
    initialTier({
      backend,
      coarsePointer: matchMedia('(pointer: coarse)').matches,
      hardwareConcurrency: navigator.hardwareConcurrency,
    });
  let studio = null;
  let pipeline = null;
  let pending = 0;
  let running = false;
  let last = 0;
  let disposed = false;

  const controller = forcedTier ? null : createTierController(tier, { onChange: next => setTier(next) });

  function setTier(next) {
    tier = next;
    const settings = tierSettings(tier);
    renderer.setPixelRatio(effectivePixelRatio(devicePixelRatio, tier));
    pipeline?.setSettings(settings);
    studio?.setShadows(settings.shadowMapSize);
    request();
  }

  /** Advance and draw one frame. @returns {boolean} whether anything wants another. */
  function drawFrame(dt) {
    let wants = false;
    for (const callback of frameCallbacks) if (callback(dt)) wants = true;
    if (rig.update(dt)) wants = true;
    for (const callback of beforeRenderCallbacks) callback();
    renderer.info.reset();
    pipeline?.render();
    return wants;
  }

  function tick(now) {
    if (disposed) return;
    const dt = last ? Math.min((now - last) / 1000, MAX_DT) : 1 / 60;
    if (last) controller?.sample(now - last);
    last = now;
    const wants = drawFrame(dt);
    const convergence = pipeline?.convergenceFrames ?? 0;
    pending = wants ? 1 + convergence : pending - 1;
    if (pending > 0) requestAnimationFrame(tick);
    else {
      running = false;
      last = 0;
    }
  }

  function request(frames = 1) {
    if (disposed) return;
    pending = Math.max(pending, frames + (pipeline?.convergenceFrames ?? 0));
    if (!running) {
      running = true;
      requestAnimationFrame(tick);
    }
  }

  function markShadowsDirty() {
    studio?.invalidateShadows();
    request();
  }

  /** @param {import('three').Object3D} object3d Content owned by the caller. */
  function addContent(object3d) {
    if (!studio) throw new Error('Set the stage model before adding content');
    const { scene } = studio;
    object3d.traverse(object => {
      // Clear parts let the light through: they neither cast nor collect a hard shadow.
      if (object.isMesh) object.castShadow = object.receiveShadow = !object.material.transparent;
    });
    scene.add(object3d);
    markShadowsDirty();

    let attached = true;
    return () => {
      if (!attached) return;
      attached = false;
      scene.remove(object3d);
      if (studio.scene === scene) markShadowsDirty();
    };
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = container;
    renderer.setPixelRatio(effectivePixelRatio(devicePixelRatio, tier));
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
    for (const callback of resizeCallbacks) callback(camera.aspect);
    request();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  return {
    renderer,
    backend,
    camera,
    rig,
    get tier() {
      return tier;
    },
    get studio() {
      return studio;
    },
    get pipeline() {
      return pipeline;
    },
    /**
     * Put the model on stage. `stageBounds` covers everything the model may occupy (the exploded
     * hero) and sizes the floor and shadows; `modelSize` (the assembled diagonal) scales GTAO.
     */
    setModel(object3d, stageBounds, { modelSize }) {
      pipeline?.dispose();
      studio?.dispose();
      const settings = tierSettings(tier);
      studio = createStudioScene({
        bounds: stageBounds,
        environment: createStudioEnvironment(renderer),
        shadowMapSize: settings.shadowMapSize,
      });
      addContent(object3d);
      pipeline = createPostPipeline(renderer, studio.scene, camera, settings, { modelSize });
      camera.far = stageBounds.getSize(new Vector3()).length() * 20;
      camera.updateProjectionMatrix();
      resize();
    },
    addContent,
    markShadowsDirty,
    /** Depth of field around a point (photo mode), or null for none. See post-pipeline's setFocus. */
    setFocus(subject) {
      pipeline?.setFocus(subject);
      request();
    },
    /** A PNG of a freshly drawn frame, without any of the page around it. @returns {Promise<Blob>} */
    capture() {
      if (disposed || !pipeline) return Promise.reject(new Error('Nothing on stage to capture'));
      drawFrame(1 / 60); // a real step: parts that turn must still count as moving (see OWN_MOTION)
      // A WebGPU canvas only holds its picture until the task that drew it ends: copy it right here.
      const copy = document.createElement('canvas');
      copy.width = canvas.width;
      copy.height = canvas.height;
      copy.getContext('2d').drawImage(canvas, 0, 0);
      request();
      return new Promise((resolve, reject) => {
        copy.toBlob(blob => (blob ? resolve(blob) : reject(new Error('The frame could not be encoded'))), 'image/png');
      });
    },
    request,
    /** cb(dt) returns true while it wants more frames. Returns an unsubscribe function. */
    onFrame(callback) {
      frameCallbacks.add(callback);
      request();
      return () => frameCallbacks.delete(callback);
    },
    /** cb() after the frame callbacks and the rig, right before rendering (e.g. upload part offsets). */
    onBeforeRender(callback) {
      beforeRenderCallbacks.add(callback);
      return () => beforeRenderCallbacks.delete(callback);
    },
    /** cb(aspect) after every resize. Returns an unsubscribe function. */
    onResize(callback) {
      resizeCallbacks.add(callback);
      return () => resizeCallbacks.delete(callback);
    },
    resize,
    dispose() {
      disposed = true;
      observer.disconnect();
      frameCallbacks.clear();
      resizeCallbacks.clear();
      beforeRenderCallbacks.clear();
      pipeline?.dispose();
      studio?.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}

// Tiered post-processing — docs/design/visual-and-render-design.md §5.2.
import { PostProcessing, UnsignedByteType, Vector3 } from 'three/webgpu';
import {
  colorToDirection,
  directionToColor,
  length,
  mix,
  mrt,
  normalView,
  output,
  pass,
  positionLocal,
  positionPrevious,
  renderOutput,
  sample,
  smoothstep,
  uniform,
  velocity,
  vec4,
} from 'three/tsl';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';

// GTAO defaults (radius 0.25, thickness 1 world unit) assume metre-scale scenes; the kit bike is ~0.34 m,
// so its reach is a fraction of the model size (6 % ≈ 2 cm, in line with the 3 cm vertex-AO bake).
const AO_REACH = 0.06;

export function aoParametersFor(modelSize) {
  return { radius: modelSize * AO_REACH, thickness: modelSize * AO_REACH };
}

// Frames TRAA needs to converge after the last change before render-on-demand may stop.
const TRAA_CONVERGENCE_FRAMES = 16;

// TRAA blends about 5 % of the new frame into a history clamped to its neighbourhood. On a part that
// turns fast under fixed lights that history is always wrong, and the clamp keeps its darkest value:
// tyres went black and the chain muddy. Surfaces that move within their own object by more than this
// per frame (metres) show the current frame instead; camera motion alone never counts.
const OWN_MOTION = Object.freeze({ from: 0.0002, to: 0.001 });

// Pure description of the chain; createPostPipeline builds exactly these steps. `focused` is the
// showroom's photo mode, the only place with depth of field, on the tiers that can pay for it.
export function postChainFor(settings, { focused = false } = {}) {
  const needsMrt = settings.ao !== 'off' || settings.aa === 'traa';
  return [
    needsMrt ? 'scene-mrt' : 'scene',
    ...(settings.ao === 'off' ? [] : [`gtao-${settings.ao}`]),
    ...(focused && settings.dof === 'showroom' ? ['dof'] : []),
    settings.aa,
    'output',
  ];
}

/** The scene with ambient occlusion: the expensive half, kept when only the steps after it change. */
function buildScene(scene, camera, chain, aoParameters) {
  const disposables = [];
  const result = { aoPass: null, motion: null };
  const scenePass = pass(scene, camera);
  disposables.push(scenePass);
  let beauty = scenePass.getTextureNode('output');
  const depth = scenePass.getTextureNode('depth');

  if (chain[0] === 'scene-mrt') {
    const targets = { output };
    const wantsAo = chain.some(step => step.startsWith('gtao-'));
    if (wantsAo) targets.normal = directionToColor(normalView);
    if (chain.includes('traa')) targets.velocity = vec4(velocity, length(positionLocal.sub(positionPrevious)), 1);
    scenePass.setMRT(mrt(targets));
    if (chain.includes('traa')) result.motion = scenePass.getTextureNode('velocity');
    if (wantsAo) {
      scenePass.getTexture('normal').type = UnsignedByteType;
      const normalTexture = scenePass.getTextureNode('normal');
      const aoPass = ao(
        depth,
        sample(uvNode => colorToDirection(normalTexture.sample(uvNode))),
        camera,
      );
      if (chain.includes('gtao-half')) aoPass.resolutionScale = 0.5;
      aoPass.radius.value = aoParameters.radius;
      aoPass.thickness.value = aoParameters.thickness;
      result.aoPass = aoPass;
      disposables.push(aoPass);
      beauty = vec4(beauty.rgb.mul(aoPass.r), beauty.a);
    }
  }
  return { ...result, beauty, depth, viewZ: scenePass.getViewZNode(), disposables };
}

/** Depth of field, antialiasing and tone mapping over a built scene. */
function buildOutput({ beauty, depth, viewZ, motion }, camera, chain, focus) {
  const disposables = [];
  let image = beauty;
  if (chain.includes('dof')) {
    const dofPass = dof(beauty, viewZ, focus.distance, focus.range, focus.bokeh);
    disposables.push(dofPass);
    image = dofPass;
  }
  if (chain.includes('traa')) {
    const traaPass = traa(image, depth, motion, camera);
    disposables.push(traaPass);
    const moving = smoothstep(OWN_MOTION.from, OWN_MOTION.to, motion.z);
    return { node: mix(traaPass, image, moving), colorTransformInChain: false, disposables };
  }
  // SMAA and FXAA expect display-referred input: tone map + sRGB first.
  const displayed = renderOutput(image);
  const aaPass = chain.includes('smaa') ? smaa(displayed) : fxaa(displayed);
  disposables.push(aaPass);
  return { node: aaPass, colorTransformInChain: true, disposables };
}

// Switching chains at runtime: the previous chain's nodes are released only after the new chain has
// rendered once. Disposing them before that left the scene meshes undrawn on WebGPU (tier change bug).
//
// Each chain draws through a camera of its own, copied from the stage's before every frame. three
// r181 caches compiled programs by camera but not by the outputs of the pass, so a new chain that
// reused the camera got programs with the old number of outputs and WebGPU drew nothing at all. It
// also keeps TRAA's jitter (setViewOffset, which rewrites the aspect) away from the stage's camera.
export function createPostPipeline(
  renderer,
  scene,
  camera,
  initialSettings,
  { createPost = r => new PostProcessing(r), modelSize = 1 } = {},
) {
  const aoParameters = aoParametersFor(modelSize);
  const post = createPost(renderer);
  const focus = { point: null, distance: uniform(1), range: uniform(1), bokeh: uniform(1) };
  const forward = new Vector3();
  let settings = null;
  let built = null; // the scene part
  let tail = null; // what runs over it
  let chain = [];
  let passCamera = null;
  let retired = [];
  // The steps that decide the scene pass: its outputs and the ambient occlusion.
  const sceneSteps = steps =>
    steps.filter(step => step.startsWith('scene') || step.startsWith('gtao') || step === 'traa');
  function build() {
    const next = postChainFor(settings, { focused: focus.point !== null });
    // Same chain (e.g. High -> balanced only changes the pixel ratio): keep it. A rebuild costs
    // compile time and leaks a few textures in three r181 (see docs/engineering-log.md).
    if (next.join() === chain.join()) return;
    if (sceneSteps(next).join() !== sceneSteps(chain).join()) {
      if (built) retired.push(...built.disposables);
      passCamera = camera.clone(false);
      built = buildScene(scene, passCamera, next, aoParameters);
    }
    if (tail) retired.push(...tail.disposables);
    chain = next;
    tail = buildOutput(built, passCamera, chain, focus);
    post.outputNode = tail.node;
    post.outputColorTransform = !tail.colorTransformInChain;
    post.needsUpdate = true;
    pipeline.convergenceFrames = chain.includes('traa') ? TRAA_CONVERGENCE_FRAMES : 0;
  }

  const pipeline = {
    convergenceFrames: 0,
    get aoPass() {
      return built?.aoPass ?? null;
    },
    /** The camera the current chain draws through. */
    get camera() {
      return passCamera;
    },
    get retiredCount() {
      return retired.length;
    },
    setSettings(next) {
      settings = next;
      build();
    },
    /**
     * Depth of field around a point, or none (null). Tiers without it ignore the request.
     * @param {{ point: Vector3, range: number, bokeh: number } | null} subject
     *   range: metres from the point at which the blur is complete.
     */
    setFocus(subject) {
      focus.point = subject && subject.point.clone();
      if (subject) {
        focus.range.value = subject.range;
        focus.bokeh.value = subject.bokeh;
      }
      build();
    },
    render() {
      // The renderer only updates the camera it draws with; picking and labels project with this one.
      camera.updateMatrixWorld();
      passCamera.copy(camera, false);
      passCamera.updateProjectionMatrix();
      if (focus.point) {
        camera.getWorldDirection(forward);
        focus.distance.value = Math.max(forward.dot(focus.point) - forward.dot(camera.position), camera.near);
      }
      post.render();
      if (retired.length) {
        retired.forEach(node => node.dispose?.());
        retired = [];
      }
    },
    dispose() {
      [...retired, ...(built?.disposables ?? []), ...(tail?.disposables ?? [])].forEach(node => node.dispose?.());
      retired = [];
      post.dispose();
    },
  };
  pipeline.setSettings(initialSettings);
  return pipeline;
}

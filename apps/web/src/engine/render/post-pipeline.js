// Tiered post-processing — docs/design/visual-and-render-design.md §5.2.
import { PostProcessing, UnsignedByteType } from 'three/webgpu';
import {
  colorToDirection,
  directionToColor,
  mrt,
  normalView,
  output,
  pass,
  renderOutput,
  sample,
  velocity,
  vec4,
} from 'three/tsl';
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

// Pure description of the chain; createPostPipeline builds exactly these steps.
export function postChainFor(settings) {
  const needsMrt = settings.ao !== 'off' || settings.aa === 'traa';
  return [
    needsMrt ? 'scene-mrt' : 'scene',
    ...(settings.ao === 'off' ? [] : [`gtao-${settings.ao}`]),
    settings.aa,
    'output',
  ];
}

function buildOutputNode(scene, camera, chain, aoParameters) {
  const disposables = [];
  const result = { aoPass: null };
  const scenePass = pass(scene, camera);
  disposables.push(scenePass);
  let beauty = scenePass.getTextureNode('output');
  const depth = scenePass.getTextureNode('depth');

  if (chain[0] === 'scene-mrt') {
    const targets = { output };
    const wantsAo = chain.some(step => step.startsWith('gtao-'));
    if (wantsAo) targets.normal = directionToColor(normalView);
    if (chain.includes('traa')) targets.velocity = velocity;
    scenePass.setMRT(mrt(targets));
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

  if (chain.includes('traa')) {
    const traaPass = traa(beauty, depth, scenePass.getTextureNode('velocity'), camera);
    disposables.push(traaPass);
    return { ...result, node: traaPass, colorTransformInChain: false, disposables };
  }
  // SMAA and FXAA expect display-referred input: tone map + sRGB first.
  const displayed = renderOutput(beauty);
  const aaPass = chain.includes('smaa') ? smaa(displayed) : fxaa(displayed);
  disposables.push(aaPass);
  return { ...result, node: aaPass, colorTransformInChain: true, disposables };
}

// Switching chains at runtime: the previous chain's nodes are released only after the new chain has
// rendered once. Disposing them before that left the scene meshes undrawn on WebGPU (tier change bug).
export function createPostPipeline(
  renderer,
  scene,
  camera,
  settings,
  { createPost = r => new PostProcessing(r), modelSize = 1 } = {},
) {
  const aoParameters = aoParametersFor(modelSize);
  const post = createPost(renderer);
  let built;
  let chain;
  let retired = [];
  const pipeline = {
    convergenceFrames: 0,
    get aoPass() {
      return built?.aoPass ?? null;
    },
    get retiredCount() {
      return retired.length;
    },
    setSettings(next) {
      const nextChain = postChainFor(next);
      // Same chain (e.g. High -> balanced only changes the pixel ratio): keep it. A rebuild costs
      // compile time and leaks a few textures in three r181 (see docs/roadmap.md).
      if (built && nextChain.join() === chain.join()) return;
      if (built) retired.push(...built.disposables);
      chain = nextChain;
      built = buildOutputNode(scene, camera, chain, aoParameters);
      post.outputNode = built.node;
      post.outputColorTransform = !built.colorTransformInChain;
      post.needsUpdate = true;
      pipeline.convergenceFrames = chain.includes('traa') ? TRAA_CONVERGENCE_FRAMES : 0;
    },
    render() {
      // TRAA jitters the camera through setViewOffset, which also rewrites camera.aspect. On its first
      // frame its targets measure 0 × 0, so the aspect became NaN and the framing never recovered.
      const { aspect } = camera;
      post.render();
      if (camera.aspect !== aspect) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
      }
      if (retired.length) {
        retired.forEach(node => node.dispose?.());
        retired = [];
      }
    },
    dispose() {
      [...retired, ...(built?.disposables ?? [])].forEach(node => node.dispose?.());
      retired = [];
      post.dispose();
    },
  };
  pipeline.setSettings(settings);
  return pipeline;
}

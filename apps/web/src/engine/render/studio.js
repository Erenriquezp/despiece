// Procedural photo studio — docs/design/visual-and-render-design.md §4.3.
import {
  CircleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowNodeMaterial,
} from 'three/webgpu';
import { clamp, color, float, length, mix, screenUV, select, smoothstep, uv, vec2 } from 'three/tsl';
import { backdropGradient, stagePalette } from './stage-palette.js';

// Emissive cards rendered once into a PMREM cube. Distances are only angular for an environment
// map; sizes and intensities are tuning constants for the look-dev spike (spec §11).
export function lightformerLayout() {
  return [
    // Overhead bank: the long highlight along the tank, the seat and the fairings' top edges.
    { name: 'top-softbox', width: 3.0, height: 1.1, position: [0, 2.2, 0.5], intensity: 5.5, color: '#ffffff' },
    // Windows on both flanks. Split panes read as a real room in the paint and leave dark gaps
    // between them, which is what separates one black part from the next.
    { name: 'window-left-a', width: 1.0, height: 1.3, position: [-1.5, 0.75, 2.0], intensity: 3.4, color: '#f4f8ff' },
    { name: 'window-left-b', width: 0.7, height: 1.3, position: [0.35, 0.75, 2.4], intensity: 2.4, color: '#f4f8ff' },
    { name: 'window-right-a', width: 1.0, height: 1.3, position: [1.3, 0.75, -2.0], intensity: 3.0, color: '#f4f8ff' },
    { name: 'window-right-b', width: 0.7, height: 1.3, position: [-0.6, 0.75, -2.4], intensity: 2.2, color: '#f4f8ff' },
    // Narrow strips fore and aft draw the outline of tyres, fork tubes and pipes.
    { name: 'strip-front', width: 0.35, height: 2.2, position: [-2.4, 0.7, 0.1], intensity: 4.0, color: '#ffffff' },
    { name: 'strip-rear', width: 0.35, height: 2.2, position: [2.4, 0.7, 0.3], intensity: 3.2, color: '#ffffff' },
    // Light returned by the pale floor, so undersides keep their colour.
    { name: 'floor-bounce', width: 4.0, height: 4.0, position: [0, -1.4, 0.01], intensity: 0.42, color: '#efeae4' },
    { name: 'warm-kicker', width: 1.4, height: 0.35, position: [0.9, 0.1, 2.3], intensity: 0.4, color: '#ffd9b0' },
  ];
}

// scene.environmentIntensity for the studio PMREM, tuned in the look-dev spike.
export const STUDIO_ENVIRONMENT_INTENSITY = 1.15;

// Dim studio walls so reflections are not black between the lightformers.
const AMBIENT_WALLS = 0.12;
const ENVIRONMENT_BLUR = 0.015;

export function createStudioEnvironment(renderer) {
  const scene = new Scene();
  scene.background = new Color(stagePalette.cycMid).multiplyScalar(AMBIENT_WALLS);
  const disposables = [];
  for (const card of lightformerLayout()) {
    const geometry = new PlaneGeometry(card.width, card.height);
    const material = new MeshBasicNodeMaterial({ side: DoubleSide });
    material.colorNode = color(card.color).mul(card.intensity);
    const mesh = new Mesh(geometry, material);
    mesh.position.fromArray(card.position);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
    disposables.push(geometry, material);
  }
  const generator = new PMREMGenerator(renderer);
  const target = generator.fromScene(scene, ENVIRONMENT_BLUR);
  disposables.forEach(item => item.dispose());
  generator.dispose();
  return target.texture;
}

// TSL version of the CSS backdrop: radial-gradient(110% 85% at 50% 36%, light, mid 45%, edge).
export function createBackdropNode() {
  const { centerX, centerY, radiusX, radiusY, midStop } = backdropGradient;
  const t = length(screenUV.sub(vec2(centerX, centerY)).div(vec2(radiusX, radiusY)));
  const light = color(stagePalette.cycLight);
  const mid = color(stagePalette.cycMid);
  const edge = color(stagePalette.cycEdge);
  const inner = mix(light, mid, clamp(t.div(midStop), 0, 1));
  const outer = mix(mid, edge, clamp(t.sub(midStop).div(1 - midStop), 0, 1));
  return select(t.lessThan(midStop), inner, outer);
}

// Key light aligned with the top softbox. The shadow frustum must cover everything that receives
// shadows (the floor): outside it ShadowNodeMaterial reads as fully shadowed.
// The shadow map is static: it renders once and then only after invalidateShadows(light). Re-rendering
// it every frame cost a full extra scene pass (CPU per object + GPU) for a scene that does not move.
export function createKeyLight(shadowMapSize, extent = 0.3) {
  const light = new DirectionalLight('#fffaf2', 3.0);
  light.position.set(-0.42, 0.95, 0.72);
  light.castShadow = shadowMapSize > 0;
  if (light.castShadow) {
    light.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    Object.assign(light.shadow.camera, {
      left: -extent,
      right: extent,
      top: extent,
      bottom: -extent,
      near: 0.1,
      far: 3,
    });
    light.shadow.camera.updateProjectionMatrix();
    light.shadow.bias = -0.0005;
    light.shadow.radius = 3;
    light.shadow.autoUpdate = false;
    light.shadow.needsUpdate = true;
  }
  return light;
}

// Call whenever a shadow caster moves, appears or disappears (assembly steps, exploded views).
export function invalidateShadows(light) {
  if (light.castShadow) light.shadow.needsUpdate = true;
}

// Cool rim light from behind-left (owner review 2026-11-25, variant C): catches the silhouettes of
// dark parts against each other. No shadows, so it costs one light term per fragment.
export const RIM_LIGHT = Object.freeze({
  color: '#cfe0ff',
  // ×1.8 in the owner's 2026-11-27 review (variant D) so dark parts keep a readable outline.
  intensity: 2.88,
  offset: Object.freeze([-0.45, 0.3, -0.55]),
});

export function createRimLight(target) {
  const light = new DirectionalLight(RIM_LIGHT.color, RIM_LIGHT.intensity);
  light.castShadow = false;
  light.target.position.copy(target);
  light.position.copy(target).add({ x: RIM_LIGHT.offset[0], y: RIM_LIGHT.offset[1], z: RIM_LIGHT.offset[2] });
  return light;
}

const FLOOR_SHADOW_OPACITY = 0.35;

export function createFloor(radius) {
  // No depth write: a shadow catcher must not occlude or feed screen-space AO (it caused a dark ring at its edge).
  const material = new ShadowNodeMaterial({ transparent: true, opacity: FLOOR_SHADOW_OPACITY, depthWrite: false });
  const floor = new Mesh(new CircleGeometry(radius, 64), material);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.castShadow = false;
  return floor;
}

// Soft ambient contact shadow under the model; present on every tier (the only shadow on Low).
const CONTACT_OPACITY = 0.42;

export function createContactShadow(width, depth) {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  material.colorNode = color(stagePalette.ink);
  const falloff = length(uv().sub(0.5).mul(2));
  material.opacityNode = float(CONTACT_OPACITY)
    .mul(smoothstep(1, 0, falloff))
    .mul(smoothstep(1, 0.2, falloff));
  const mesh = new Mesh(new PlaneGeometry(width, depth), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = -1;
  return mesh;
}

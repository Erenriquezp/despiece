// Shader contract for the hero offset node, generated in Node for both backends of three 0.181.2
// (pinned exactly). The renderer stubs below stand in for a GPU device; they are tied to that version
// and must be revisited on upgrade. GPU execution itself is checked in the browser (lookdev ?model=hero).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Mesh,
  PerspectiveCamera,
  RenderTarget,
  Scene,
  WebGPURenderer,
} from 'three/webgpu';
import { mrt, output, positionGeometry, velocity } from 'three/tsl';
import { createPartOffsets } from '../src/engine/hero/part-offsets.js';
import { createPartTints } from '../src/engine/hero/part-tints.js';
import { materialColor } from 'three/tsl';
import { createPhysicalMaterial } from '../src/engine/render/physical-materials.js';

function buildShaders({ forceWebGL }) {
  const offsets = createPartOffsets(1025, () => [0, 0, 0, 1, 1, 0]); // two rows exercise the div/mod texel path
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  geometry.setAttribute('_part', new BufferAttribute(new Uint32Array([1024, 1024, 1024]), 1));
  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 1));
  const target = new RenderTarget(1, 1, { count: 2 });
  target.textures[0].name = 'output';
  target.textures[1].name = 'velocity';

  const renderer = new WebGPURenderer({ forceWebGL, canvas: {} });
  renderer.backend.extensions = { has: () => false };
  renderer.backend.utils = { getTextureSampleData: () => ({ primarySamples: 1 }) };
  renderer.hasFeature = () => false;
  renderer.setRenderTarget(target);
  renderer.setMRT(mrt({ output, velocity }));

  const material = createPhysicalMaterial('absRed', { vertexAO: false, surfacePosition: positionGeometry });
  material.positionNode = offsets.positionFn;
  material.colorNode = createPartTints(1025).colorNode(materialColor);
  const builder = renderer.backend.createNodeBuilder(new Mesh(geometry, material), renderer);
  builder.scene = scene;
  builder.camera = new PerspectiveCamera();
  builder.context.material = material;
  builder.lightsNode = renderer.lighting.createNode(scene.children);
  builder.build();
  return { vertex: builder.vertexShader, fragment: builder.fragmentShader };
}

function assertCollapsedPositions(vertex) {
  const branches = [
    ...vertex.matchAll(
      /if \( \( (\w+)\.w > 0\.5 \) \) \{\s*(\w+) = heroPartCenter;\s*\} else \{[^}]*?\2 = \(([^;]*)\+ heroPartCenter \);\s*\}/g,
    ),
  ];
  assert.equal(branches.length, 2, 'both frames select the pivot when their offset texel is hidden');
  const [[, previousOffset, previousBase, before], [, currentOffset, currentBase, now]] = branches;
  assert.notEqual(previousOffset, currentOffset);
  assert.match(now, /cross\( heroPartRotation\.xyz/, 'this frame turns about the pivot');
  assert.match(before, /cross\( heroPartRotationPrevious\.xyz/, 'the previous frame turns with its own rotation');
  assert.doesNotMatch(before, /heroPartRotation\./);
  assert.match(vertex, /normalLocal = \( normalLocal \+[^;]*heroPartRotation/, 'lighting follows the turned part');
  assert.match(vertex, new RegExp(`positionPrevious = \\( ${previousBase} \\+ ${previousOffset}\\.xyz \\)`));
  assert.match(vertex, new RegExp(`positionLocal = \\( ${currentBase} \\+ ${currentOffset}\\.xyz \\)`));
}

test('WGSL: unsigned part ids, integer texel loads and collapse in both poses', () => {
  const { vertex, fragment } = buildShaders({ forceWebGL: false });
  assert.match(vertex, /_part\s*:\s*u32/);
  assert.match(vertex, /textureLoad\(/);
  assertCollapsedPositions(vertex);
  assert.match(fragment, /positionPrevious/, 'the velocity output reads it');
});

test('GLSL (WebGL2 fallback): unsigned part ids, texelFetch and collapse in both poses', () => {
  const { vertex, fragment } = buildShaders({ forceWebGL: true });
  assert.match(vertex, /in\s+uint\s+_part/);
  assert.match(vertex, /texelFetch\(/);
  assertCollapsedPositions(vertex);
  assert.match(fragment, /positionPrevious/);
});

test('materials with surface relief light the turned normal, not the one in the file', () => {
  for (const forceWebGL of [false, true]) {
    const { vertex, fragment } = buildShaders({ forceWebGL });
    const turned = vertex.search(/normalLocal = \( normalLocal \+[^;]*heroPartRotation/);
    const passedOn = vertex.search(/vNormalLocal = normalLocal/);
    assert.ok(turned > 0 && passedOn > turned, 'the varying carries the normal after the turn');
    assert.match(fragment, /normalView = [^;]*vNormalLocal/);
  }
});

// Tints are read per vertex (constant per part) and passed on as a vec4 varying, so the fragment
// stage never needs the integer part id, which would require flat interpolation.
test('part tints are read in the vertex stage and mixed into the colour in the fragment stage', () => {
  for (const [forceWebGL, load] of [
    [false, /textureLoad\(/g],
    [true, /texelFetch\(/g],
  ]) {
    const { vertex, fragment } = buildShaders({ forceWebGL });
    assert.equal(vertex.match(load).length, 6, 'pivot, offsets and rotation now and before, tint');
    assert.doesNotMatch(fragment, load);
    assert.match(fragment, /mix\([^;]*vHeroTint/, 'the tint varying feeds the colour mix');
  }
});

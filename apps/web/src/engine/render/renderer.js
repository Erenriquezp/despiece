// WebGPU renderer with automatic WebGL2 fallback — ADR 0007.
import { NeutralToneMapping, PCFSoftShadowMap, WebGPURenderer } from 'three/webgpu';

export async function createRenderer({ canvas, forceWebGL = false }) {
  const renderer = new WebGPURenderer({ canvas, antialias: false, forceWebGL });
  await renderer.init();
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  const backend = renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2';
  return { renderer, backend };
}

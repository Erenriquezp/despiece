import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export function createModelLoader() {
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
}

/** Load one big model, decompressing it away from the page's thread. */
export async function loadInWorkers(url) {
  MeshoptDecoder.useWorkers(2);
  try {
    return await createModelLoader().loadAsync(url);
  } finally {
    MeshoptDecoder.useWorkers(0); // closes them once they are done
  }
}

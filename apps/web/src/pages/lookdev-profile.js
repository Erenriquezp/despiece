// Dev-only GPU profiling for the look-dev page (/lookdev.html?profile).
// Each experiment changes exactly one variable against the tier baseline and restores it afterwards.
import { PCFShadowMap, PCFSoftShadowMap } from 'three/webgpu';
import { profileFrames } from '../engine/render/gpu-profiler.js';
import { invalidateShadows } from '../engine/render/studio.js';

function slotMaterials(model) {
  const materials = new Set();
  model.traverse(object => {
    if (!object.isMesh) return;
    for (const material of [object.material].flat()) materials.add(material);
  });
  return [...materials];
}

function meshes(model) {
  const list = [];
  model.traverse(object => {
    if (object.isMesh) list.push(object);
  });
  return list;
}

function setOnMaterials(materials, values) {
  const previous = materials.map(material => Object.fromEntries(Object.keys(values).map(key => [key, material[key]])));
  for (const material of materials) {
    Object.assign(material, values);
    material.needsUpdate = true;
  }
  return () =>
    materials.forEach((material, index) => {
      Object.assign(material, previous[index]);
      material.needsUpdate = true;
    });
}

export function lookdevExperiments({ renderer, pipeline, rig, model, settings, pixelRatio }) {
  const materials = slotMaterials(model);
  const parts = meshes(model);
  return [
    { id: 'baseline', label: 'Base del nivel', apply: () => () => {} },
    {
      id: 'shadow-dynamic',
      label: 'Sombra re-renderizada en cada fotograma (comportamiento anterior)',
      apply: () => {
        if (!rig.key.castShadow) return () => {};
        rig.key.shadow.autoUpdate = true;
        return () => {
          rig.key.shadow.autoUpdate = false;
        };
      },
    },
    {
      id: 'no-shadows',
      label: 'Sin mapa de sombras',
      apply: () => {
        rig.setShadows(0);
        return () => rig.setShadows(settings.shadowMapSize);
      },
    },
    {
      id: 'no-receive',
      label: 'La moto no recibe sombras',
      apply: () => {
        parts.forEach(mesh => {
          mesh.receiveShadow = false;
        });
        return () =>
          parts.forEach(mesh => {
            mesh.receiveShadow = true;
          });
      },
    },
    {
      id: 'shadow-pcf',
      label: 'PCFShadowMap en lugar de PCFSoft',
      apply: () => {
        // A filter change reallocates the shadow target; the static map must render again.
        renderer.shadowMap.type = PCFShadowMap;
        const restore = setOnMaterials(materials, {});
        invalidateShadows(rig.key);
        return () => {
          renderer.shadowMap.type = PCFSoftShadowMap;
          restore();
          invalidateShadows(rig.key);
        };
      },
    },
    {
      id: 'flat-surface',
      label: 'Sin micro-superficie procedural (ruido)',
      apply: () => setOnMaterials(materials, { roughnessNode: null, normalNode: null }),
    },
    {
      id: 'no-coat-sheen',
      label: 'Sin clearcoat ni sheen',
      apply: () => setOnMaterials(materials, { clearcoat: 0, sheen: 0 }),
    },
    {
      id: 'no-ao',
      label: 'Sin GTAO',
      apply: () => {
        pipeline.setSettings({ ...settings, ao: 'off' });
        return () => pipeline.setSettings(settings);
      },
    },
    {
      id: 'ao-full',
      label: 'GTAO a resolución completa (High anterior)',
      apply: () => {
        if (settings.ao !== 'half' || settings.aa !== 'traa') return () => {};
        pipeline.setSettings({ ...settings, ao: 'full' });
        return () => pipeline.setSettings(settings);
      },
    },
    {
      id: 'aa-traa',
      label: 'TRAA en lugar del AA del nivel',
      apply: () => {
        if (settings.aa === 'traa') return () => {};
        pipeline.setSettings({ ...settings, aa: 'traa' });
        return () => pipeline.setSettings(settings);
      },
    },
    {
      id: 'aa-fxaa',
      label: 'FXAA en lugar del AA del nivel',
      apply: () => {
        pipeline.setSettings({ ...settings, aa: 'fxaa' });
        return () => pipeline.setSettings(settings);
      },
    },
    {
      id: 'dpr-1',
      label: 'Pixel ratio 1',
      apply: () => {
        renderer.setPixelRatio(1);
        return () => renderer.setPixelRatio(pixelRatio);
      },
    },
    // Control: a second baseline at the end exposes thermal drift or leftovers from earlier experiments.
    { id: 'baseline-end', label: 'Base del nivel (control final)', apply: () => () => {} },
  ];
}

const fmt = ms => ms.toFixed(2).padStart(6);

export function formatProfile({ tier, backend, size, results }) {
  const base = results.find(result => result.id === 'baseline')?.summary?.throughputMs;
  const lines = [
    `Nivel ${tier} · ${backend} · ${size}`,
    'ms/fotograma = rendimiento real (fotogramas seguidos hasta vaciar la cola de GPU)',
    'Σ pases = suma de timestamps por pase sin el canvas (orientativo: los pases se solapan)',
    'ms/fot.  Δ base  Σ pases  experimento',
  ];
  for (const { id, label, summary, error } of results) {
    if (error) {
      lines.push(`  error: ${id} — ${error}`);
      continue;
    }
    const delta = base === undefined ? 0 : summary.throughputMs - base;
    const signed = `${delta >= 0 ? '+' : '-'}${Math.abs(delta).toFixed(2)}`.padStart(7);
    lines.push(`${fmt(summary.throughputMs)}  ${signed}  ${fmt(summary.medianMs)}  ${label}`);
  }
  const control = results.find(result => result.id === 'baseline-end')?.summary?.throughputMs;
  if (base !== undefined && control !== undefined && Math.abs(control - base) > base * 0.1) {
    lines.push(
      '',
      `Aviso: la base final (${control.toFixed(1)} ms) difiere más de un 10 % de la inicial: algún experimento contaminó los siguientes. Repite los sospechosos con ?profile=<ids>.`,
    );
  }
  const baseline = results.find(result => result.id === 'baseline');
  if (baseline?.summary) {
    lines.push('', 'Pases de la base (mediana ms · destino)');
    for (const pass of baseline.summary.passes)
      lines.push(`${fmt(pass.medianMs)}  ${pass.pass.padEnd(6)} ${pass.label}`);
  }
  return lines.join('\n');
}

// only: experiment ids to run (baselines always run), e.g. from ?profile=no-ao,dpr-1.
export async function runLookdevProfile(context, { frames = 40, warmup = 12, only = [], onProgress = () => {} } = {}) {
  const { renderer, pipeline } = context;
  const results = [];
  const experiments = lookdevExperiments(context).filter(
    experiment => !only.length || experiment.id.startsWith('baseline') || only.includes(experiment.id),
  );
  for (const [index, experiment] of experiments.entries()) {
    onProgress(`Perfilando ${index + 1}/${experiments.length}: ${experiment.label}`);
    const restore = experiment.apply();
    try {
      const summary = await profileFrames(renderer, () => pipeline.render(), { frames, warmup });
      results.push({ id: experiment.id, label: experiment.label, summary });
    } catch (error) {
      results.push({ id: experiment.id, label: experiment.label, error: error.message });
    } finally {
      restore();
    }
  }
  return results;
}

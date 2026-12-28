// GPU frame profiling through WebGPU timestamp queries (renderer created with trackTimestamp).
// Dev tooling for the render performance pass — see docs/engineering-log.md.

// three names each render-pass query "r:<frameCall>:<renderContextId>:f<frameId>". Passes that share
// a render context (e.g. full-screen quads with the same target format) differ only by frameCall,
// so a pass is identified by "<frameCall>:<renderContextId>".
const QUERY_UID = /^r:(\d+):(\d+):f(\d+)$/;

export function passKeyOf(uid) {
  const match = QUERY_UID.exec(uid);
  return match ? `${match[1]}:${match[2]}` : null;
}

// Render-pass timings of the newest frame, in submission order.
export function passesOfLastFrame(timestamps) {
  let lastFrame = -1;
  const parsed = [];
  for (const [uid, ms] of timestamps) {
    const match = QUERY_UID.exec(uid);
    if (!match) continue;
    const frame = Number(match[3]);
    lastFrame = Math.max(lastFrame, frame);
    parsed.push({ pass: `${match[1]}:${match[2]}`, call: Number(match[1]), frame, ms });
  }
  return parsed
    .filter(entry => entry.frame === lastFrame)
    .sort((a, b) => a.call - b.call)
    .map(({ pass, ms }) => ({ pass, ms }));
}

const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const p75 = values => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(0.75 * sorted.length) - 1)];
};

// The pass that draws into the canvas also waits for the swap chain, so its timestamp mixes GPU
// work with presentation stalls (huge in throttled or background tabs). It is reported apart
// and excluded from the offscreen total, which is the number to compare between experiments.
export function summarizeFrames(frames, labels = new Map()) {
  if (!frames.length) throw new RangeError('No frames to summarize');
  const isCanvas = pass => labels.get(pass) === 'canvas';
  const byPass = new Map();
  const offscreen = [];
  const canvas = [];
  for (const frame of frames) {
    let offscreenMs = 0;
    let canvasMs = 0;
    for (const { pass, ms } of frame.passes) {
      if (!byPass.has(pass)) byPass.set(pass, []);
      byPass.get(pass).push(ms);
      if (isCanvas(pass)) canvasMs += ms;
      else offscreenMs += ms;
    }
    offscreen.push(offscreenMs);
    canvas.push(canvasMs);
  }
  return {
    frames: frames.length,
    medianMs: median(offscreen),
    p75Ms: p75(offscreen),
    canvasMedianMs: median(canvas),
    passes: [...byPass].map(([pass, values]) => ({
      pass,
      label: labels.get(pass) ?? '?',
      medianMs: median(values),
      count: values.length,
    })),
  };
}

export function describeRenderTarget(target) {
  if (!target) return 'canvas';
  const name = target.texture?.name || target.name || 'target';
  return `${name} ${target.width}×${target.height}${target.textures?.length > 1 ? ` mrt${target.textures.length}` : ''}`;
}

// three advances its frame (and runs once-per-frame node updates such as the scene pass, GTAO,
// TRAA and shadow maps) only in its own animation loop. Synchronous renders inside one task would
// share a frame id and redraw cached results, so every profiled render advances the frame first,
// mirroring Animation.update() in three r181 (internal API; dev tooling only).
export function advanceFrame(renderer) {
  if (renderer.info.autoReset === true) renderer.info.reset();
  const { nodeFrame } = renderer._nodes;
  nodeFrame.update();
  renderer.info.frame = nodeFrame.frameId;
}

// Per-pass timestamps can overlap on GPUs that pipeline passes, so the authoritative number is
// throughput: frames rendered back to back in one task (one canvas texture, no vsync or
// presentation wait), timed until the queue drains. Includes CPU encoding, as real frames do.
export async function measureThroughput(
  renderer,
  renderFrame,
  { frames = 20, batches = 3, now = () => performance.now() } = {},
) {
  const { device } = renderer.backend;
  const perFrame = [];
  for (let batch = 0; batch < batches; batch++) {
    await device.queue.onSubmittedWorkDone();
    const start = now();
    for (let i = 0; i < frames; i++) {
      advanceFrame(renderer);
      renderFrame(i);
    }
    await device.queue.onSubmittedWorkDone();
    perFrame.push((now() - start) / frames);
    await renderer.resolveTimestampsAsync('render');
  }
  return median(perFrame);
}

// Renders `frames` frames after `warmup`, resolving GPU timestamps after each one so every
// sample covers exactly one frame. Callers must keep other rendering paused meanwhile.
export async function profileFrames(renderer, renderFrame, { warmup = 10, frames = 30 } = {}) {
  const { backend } = renderer;
  const pool = backend.timestampQueryPool?.render;
  if (!backend.isWebGPUBackend || !backend.trackTimestamp || !pool) {
    throw new Error('GPU profiling needs WebGPU with trackTimestamp enabled');
  }
  // three assigns the query uid before beginRender, so the hook can label each pass by its target.
  const labels = new Map();
  const ownBeginRender = Object.hasOwn(backend, 'beginRender');
  const beginRender = backend.beginRender;
  backend.beginRender = function labelledBeginRender(renderContext) {
    const key = passKeyOf(backend.get(renderContext).timestampUID ?? '');
    if (key) labels.set(key, describeRenderTarget(renderContext.renderTarget));
    return beginRender.call(this, renderContext);
  };
  // A WebGPU validation error means some passes were not drawn (e.g. an incompatible cached
  // pipeline), so the timings describe a broken frame: report it instead of a number.
  backend.device.pushErrorScope('validation');
  let scopeOpen = true;
  try {
    for (let i = 0; i < warmup; i++) {
      advanceFrame(renderer);
      renderFrame(i);
      await renderer.resolveTimestampsAsync('render');
    }
    pool.timestamps.clear();
    /** @type {{ passes: { pass: string, ms: number }[] }[]} */
    const samples = [];
    // A resolve that returns no fresh entries would read as a free frame: retry instead.
    for (let attempt = 0; samples.length < frames && attempt < frames * 2; attempt++) {
      advanceFrame(renderer);
      renderFrame(warmup + samples.length);
      await renderer.resolveTimestampsAsync('render');
      const passes = passesOfLastFrame(pool.timestamps);
      pool.timestamps.clear();
      if (passes.length) samples.push({ passes });
    }
    const summary = summarizeFrames(samples, labels);
    summary.throughputMs = await measureThroughput(renderer, renderFrame);
    scopeOpen = false;
    const validation = await backend.device.popErrorScope();
    if (validation)
      throw new Error(`WebGPU validation error, frame not rendered correctly: ${validation.message.split('\n')[0]}`);
    return summary;
  } finally {
    if (scopeOpen) await backend.device.popErrorScope();
    if (ownBeginRender) backend.beginRender = beginRender;
    else delete backend.beginRender;
  }
}

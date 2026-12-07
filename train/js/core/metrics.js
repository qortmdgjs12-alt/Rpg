export function rendererIdentity(renderer) {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
  const rendererType = !gpu || /swiftshader|llvmpipe|softpipe|software|basic render driver/i.test(gpu)
    ? 'software' : 'gpu';
  return { renderer: rendererType, gpu };
}

export function createMetrics(renderer, scene) {
  const identity = rendererIdentity(renderer);
  const intervals = [];
  return {
    add(ms) {
      if (ms <= 0 || ms > 250) return;
      intervals.push(ms);
      if (intervals.length > 240) intervals.shift();
    },
    clear() { intervals.length = 0; },
    report(preset, samples = intervals) {
      const percentile = (values, p) => values.length ? values[Math.ceil(values.length * p) - 1] : null;
      const ordered = [...samples].sort((a, b) => a - b);
      const fps = [...ordered].reverse().map(ms => 1000 / ms);
      const frameMsP95 = percentile(ordered, 0.95);
      let lights = 0;
      scene.traverseVisible(object => { if (object.isLight) lights++; });
      const { calls, triangles } = renderer.info.render;
      const { textures, geometries } = renderer.info.memory;
      return {
        fpsP50: percentile(fps, 0.5), fpsP95: frameMsP95 === null ? null : 1000 / frameMsP95,
        frameMsP95, frameMsP99: percentile(ordered, 0.99),
        drawCalls: calls, triangles, textures, geometries, gpuMiB: null, lights,
        env: { ...identity, res: [renderer.domElement.width, renderer.domElement.height], preset },
        sampleFrames: samples.length,
      };
    },
  };
}

export async function measureIntervals(warmupMs, sampleMs) {
  const next = () => new Promise(resolve => requestAnimationFrame(resolve));
  const ready = await next();
  let previous = ready;
  while (previous - ready < warmupMs) previous = await next();
  const started = previous;
  const samples = [];
  while (previous - started < sampleMs) {
    const now = await next();
    if (now > previous) samples.push(now - previous);
    previous = now;
  }
  return samples;
}

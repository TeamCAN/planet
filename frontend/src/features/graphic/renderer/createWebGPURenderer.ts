import { WebGPURenderer } from 'three/webgpu';
import { enableAsyncComputePreparation } from './asyncComputePreparation';
export { getRendererBackendName } from './rendererCapabilities';

const WEBGL_OVERRIDE_KEY = 'planet.renderer.forceWebGL';

function shouldForceWebGL(): boolean {
  if (typeof window === 'undefined') return false;

  // WebGPU is exposed only in secure contexts (HTTPS or localhost). LAN development
  // addresses served over HTTP must use the renderer's WebGL 2 backend.
  if (!window.isSecureContext || !('gpu' in window.navigator)) return true;

  const query = new URLSearchParams(window.location.search).get('renderer');
  if (query === 'webgl') return true;
  if (query === 'webgpu') return false;

  return window.localStorage.getItem(WEBGL_OVERRIDE_KEY) === 'true';
}

// R3F can configure the same Canvas again while async initialization is pending.
// Share that renderer so two GPU contexts cannot resize the same drawing buffer.
const rendererInitializations = new WeakMap<object, Promise<WebGPURenderer>>();

export function createWebGPURenderer(props: Record<string, unknown>) {
  const canvas = props.canvas as object | undefined;
  const pending = canvas && rendererInitializations.get(canvas);
  if (pending) return pending;
  const initialization = initializeRenderer(props);
  if (canvas) {
    rendererInitializations.set(canvas, initialization);
    void initialization.catch(() => rendererInitializations.delete(canvas));
  }
  return initialization;
}

async function initializeRenderer(props: Record<string, unknown>) {
  const renderer = new WebGPURenderer({
    ...props,
    antialias: false,
    powerPreference: 'high-performance',
    forceWebGL: shouldForceWebGL(),
  });

  await renderer.init();
  enableAsyncComputePreparation(renderer);
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('loading-perf')) {
    const renderObject = renderer.renderObject;
    let depth = 0;
    let samples: { name: string; cameraId: number; material: string; milliseconds: number }[] = [];
    renderer.renderObject = function (...args: Parameters<typeof renderObject>) {
      if (depth === 0) samples = [];
      depth += 1;
      const startedAt = performance.now();
      let result;
      try { result = renderObject.apply(this, args); }
      finally { depth -= 1; }
      const milliseconds = performance.now() - startedAt;
      if (depth > 0 && milliseconds > 3 && args[0].name !== 'RTT') samples.push({ name: args[0].name || args[0].parent?.name || args[0].type, cameraId: args[2].id, material: args[4].type, milliseconds: Math.round(milliseconds) });
      if (milliseconds > 30) console.info('[Slow render object] ' + JSON.stringify({ name: args[0].name || args[0].parent?.name, camera: args[2].name, cameraId: args[2].id, material: args[4].type, milliseconds: Math.round(milliseconds) }));
      if (depth === 0 && milliseconds > 100) console.info('[Slow render breakdown] ' + JSON.stringify(samples));
      return result;
    };
  }
  return renderer;
}

import { WebGPURenderer } from 'three/webgpu';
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

export async function createWebGPURenderer(props: Record<string, unknown>) {
  const renderer = new WebGPURenderer({
    ...props,
    antialias: false,
    powerPreference: 'high-performance',
    forceWebGL: shouldForceWebGL(),
  });

  await renderer.init();
  return renderer;
}

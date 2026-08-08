import { WebGPURenderer } from 'three/webgpu';

const WEBGL_OVERRIDE_KEY = 'planet.renderer.forceWebGL';

function shouldForceWebGL(): boolean {
  if (typeof window === 'undefined') return false;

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

export function getRendererBackendName(renderer: WebGPURenderer): 'webgpu' | 'webgl2' {
  return 'isWebGPUBackend' in renderer.backend ? 'webgpu' : 'webgl2';
}

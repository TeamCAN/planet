import type { WebGPURenderer } from 'three/webgpu';

export type RendererBackendName = 'webgpu' | 'webgl2';

export interface RendererLimits {
  readonly maxTextureSize: number | null;
  readonly maxStorageBufferBindingSize: number | null;
  readonly maxComputeInvocationsPerWorkgroup: number | null;
  readonly maxComputeWorkgroupSizeX: number | null;
}

export interface RendererCapabilities {
  readonly backend: RendererBackendName;
  readonly compute: boolean;
  readonly timestampQuery: boolean;
  readonly indirectFirstInstance: boolean;
  readonly limits: RendererLimits;
}

interface BackendIntrospection {
  gl?: WebGL2RenderingContext;
  trackTimestamp?: boolean;
  disjoint?: unknown;
  device?: {
    features?: ReadonlySet<string>;
    limits?: {
      maxTextureDimension2D?: number;
      maxStorageBufferBindingSize?: number;
      maxComputeInvocationsPerWorkgroup?: number;
      maxComputeWorkgroupSizeX?: number;
    };
  };
}

function getBackend(renderer: WebGPURenderer): BackendIntrospection {
  return renderer.backend as BackendIntrospection;
}

export function getRendererBackendName(renderer: WebGPURenderer): RendererBackendName {
  return 'isWebGPUBackend' in renderer.backend ? 'webgpu' : 'webgl2';
}

export function readRendererCapabilities(renderer: WebGPURenderer): RendererCapabilities {
  const backend = getBackend(renderer);
  const backendName = getRendererBackendName(renderer);
  const device = backend.device;

  return {
    backend: backendName,
    compute: backendName === 'webgpu',
    timestampQuery: backendName === 'webgpu'
      ? device?.features?.has('timestamp-query') ?? false
      : backend.disjoint != null,
    indirectFirstInstance: device?.features?.has('indirect-first-instance') ?? false,
    limits: {
      maxTextureSize: device?.limits?.maxTextureDimension2D
        ?? (backend.gl ? backend.gl.getParameter(backend.gl.MAX_TEXTURE_SIZE) as number : null),
      maxStorageBufferBindingSize: device?.limits?.maxStorageBufferBindingSize ?? null,
      maxComputeInvocationsPerWorkgroup:
        device?.limits?.maxComputeInvocationsPerWorkgroup ?? null,
      maxComputeWorkgroupSizeX: device?.limits?.maxComputeWorkgroupSizeX ?? null,
    },
  };
}

export function setRendererTimestampTracking(
  renderer: WebGPURenderer,
  enabled: boolean,
): void {
  getBackend(renderer).trackTimestamp = enabled;
}

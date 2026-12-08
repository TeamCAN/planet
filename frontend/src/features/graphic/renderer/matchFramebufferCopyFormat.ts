import type { WebGPURenderer } from 'three/webgpu';

interface GpuTextureData {
  texture?: { format: string };
}

interface CopyContext {
  textures: import('three').Texture[] | null;
}

export function matchFramebufferCopyFormat(renderer: WebGPURenderer): void {
  if (!('isWebGPUBackend' in renderer.backend)) return;

  const internals = renderer as WebGPURenderer & { _currentRenderContext: CopyContext | null };
  const backend = renderer.backend as typeof renderer.backend & {
    get(texture: import('three').Texture): GpuTextureData;
  };
  const copy = renderer.copyFramebufferToTexture.bind(renderer);

  renderer.copyFramebufferToTexture = (texture, rectangle) => {
    const source = internals._currentRenderContext?.textures?.[0];
    if (source) {
      const sourceFormat = backend.get(source).texture?.format;
      const destinationFormat = backend.get(texture).texture?.format;
      if (sourceFormat && destinationFormat && sourceFormat !== destinationFormat) {
        // Three.js가 캔버스 형식으로 캐시한 텍스처를 scene pass 형식으로 재생성
        texture.needsUpdate = true;
      }
    }
    return copy(texture, rectangle);
  };
}

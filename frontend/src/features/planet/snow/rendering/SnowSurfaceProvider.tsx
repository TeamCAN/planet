import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { SnowDepthField, type SnowDepthFieldConfig } from '../depth/SnowDepthField';
import { SnowChunkStore } from '../depth/SnowChunkStore';
import type { WebGPURenderer } from 'three/webgpu';

interface SnowSurfaceProviderProps {
    config?: Partial<SnowDepthFieldConfig>;
}

let snowSessionInitialized = false;

// SnowDepthField 초기화
export function SnowSurfaceProvider({ config }: SnowSurfaceProviderProps) {
    const gl = useThree((s) => s.gl);

    useEffect(() => {
        if (!snowSessionInitialized) {
            SnowChunkStore.resetAll();
            snowSessionInitialized = true;
        }
        const renderer = gl as unknown as WebGPURenderer;
        SnowDepthField.init(renderer, config);
        return () => SnowDepthField.dispose(renderer);
    }, [gl, config]);

    return null;
}

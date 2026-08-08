import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { SnowDepthField, type SnowDepthFieldConfig } from './snowDepthField';
import { SnowChunkStore } from './snowChunkStore';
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
        SnowDepthField.init(gl as unknown as WebGPURenderer, config);
    }, [gl, config]);

    return null;
}

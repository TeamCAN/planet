import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { SnowDepthField, type SnowDepthFieldConfig } from '../depth/SnowDepthField';
import type { WebGPURenderer } from 'three/webgpu';

interface SnowSurfaceProviderProps {
    config?: Partial<SnowDepthFieldConfig>;
}

// 행성 선택 화면의 사전 준비와 착륙 물리가 함께 쓰므로 마지막 사용처가 사라질 때만 해제
let providerCount = 0;

// SnowDepthField 초기화
export function SnowSurfaceProvider({ config }: SnowSurfaceProviderProps) {
    const gl = useThree((s) => s.gl);

    useEffect(() => {
        const renderer = gl as unknown as WebGPURenderer;
        providerCount += 1;
        SnowDepthField.init(renderer, config);
        return () => {
            providerCount -= 1;
            if (providerCount === 0) SnowDepthField.dispose(renderer);
        };
    }, [gl, config]);

    return null;
}

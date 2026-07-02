import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { SnowDepthField, type SnowDepthFieldConfig } from './snowDepthField';

interface SnowSurfaceProviderProps {
    config?: Partial<SnowDepthFieldConfig>;
}

// SnowDepthField 초기화
export function SnowSurfaceProvider({ config }: SnowSurfaceProviderProps) {
    const gl = useThree((s) => s.gl);

    useEffect(() => {
        SnowDepthField.init(gl, config);
    }, [gl, config]);

    return null;
}

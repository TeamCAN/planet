import * as THREE from 'three';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { getSnowShellChunks } from './snowGeometry';
import { SnowSurfaceMaterial } from '@/features/graphic/materials/SnowSurfaceMaterial';
import { planetSettings } from '@/features/planet/constants';
import { useChunkOcclusionCulling } from '@/features/planet/hooks/useChunkOcclusionCulling';

// snow shell의 시각적 두께
const MAX_SNOW_HEIGHT = 0.25;

// chunk당 mesh density (총 삼각형 ≈ 20·N²)
const DETAIL = 768;

// chunk occlusion 판정용 occluder 반경 (행성 최소 반경)
const PLANET_OCCLUDER_RADIUS = planetSettings.radius + planetSettings.seaLevel;

export default function SnowShellRenderer() {
    const [ready, setReady] = useState(false);
    useEffect(() => {
        const id = requestAnimationFrame(() => setReady(true));
        return () => cancelAnimationFrame(id);
    }, []);

    if (!ready) return null;

    return <SnowShellMeshes />;
}

function SnowShellMeshes() {
    // 20개 chunk geometry
    const chunks = useMemo(
        () => getSnowShellChunks({ detail: DETAIL, maxSnowHeight: MAX_SNOW_HEIGHT }),
        [],
    );

    // 공유 material
    const material = useMemo(
        () => new SnowSurfaceMaterial({
            snowColor: '#ebf3fa',
            roughness: 0.95,
            metalness: 0.0,
            flatShading: true,
            maxSnowHeight: MAX_SNOW_HEIGHT,
            // 깎인 vertex를 행성 표면 아래로 밀어 z-test로 가림
            carveDepth: 1.0,
            // 카메라가 trail 안에 있을 때 벽 안쪽도 보이게
            side: THREE.DoubleSide,
        }),
        [],
    );

    const chunkRefs = useRef<(THREE.Mesh | null)[]>([]);
    const chunkGeometries = useMemo(() => chunks.map((c) => c.geometry), [chunks]);

    // chunk별 occlusion culling
    const updateOcclusion = useChunkOcclusionCulling({
        chunks: chunkGeometries,
        chunkRefs,
        occluderRadius: PLANET_OCCLUDER_RADIUS,
        // 카메라가 행성 안에 있을 땐 shell 전체 숨김
        insideBehavior: 'hide',
    });

    const debugLoggedRef = useRef(0);
    useFrame(({ camera }) => {
        updateOcclusion(camera);
        if (debugLoggedRef.current < 3) {
            debugLoggedRef.current++;
            const visibles = chunkRefs.current.map((m) => m?.visible);
            const camMag = Math.sqrt(camera.position.dot(camera.position));
            console.log('[SnowShell debug]', {
                frame: debugLoggedRef.current,
                chunkCount: chunks.length,
                visibles,
                visibleCount: visibles.filter(Boolean).length,
                camPos: camera.position.toArray(),
                camMag,
                occluderR: PLANET_OCCLUDER_RADIUS,
            });
        }
    });

    return (
        <>
            {chunks.map((chunk, i) => (
                <mesh
                    key={chunk.chunkId}
                    ref={(el) => { chunkRefs.current[i] = el; }}
                    geometry={chunk.geometry}
                    material={material}
                    userData={{ chunkId: chunk.chunkId }}
                    // 행성 다음에 그려서 z-test가 행성 depth와 비교되도록
                    renderOrder={1}
                    receiveShadow
                    castShadow={false}
                />
            ))}
        </>
    );
}

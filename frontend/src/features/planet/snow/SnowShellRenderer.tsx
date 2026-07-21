import * as THREE from 'three';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { getSnowShellChunks } from './snowGeometry';
import { SnowSurfaceMaterial } from '@/features/graphic/materials/SnowSurfaceMaterial';
import { planetSettings } from '@/features/planet/constants';
import { useChunkOcclusionCulling } from '@/features/planet/hooks/useChunkOcclusionCulling';
import { useSnowImpactHillStore } from './SnowImpactHillStore';

// Visual thickness of the snow shell
const MAX_SNOW_HEIGHT = 0.25;

// Mesh density per chunk (total triangles ~= 20*N^2)
const DETAIL = 768;

// Occluder radius used for chunk occlusion testing (minimum planet radius)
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
    const impactHills = useSnowImpactHillStore((s) => s.hills);
    // 20 chunk geometries
    const chunks = useMemo(
        () => getSnowShellChunks({ detail: DETAIL, maxSnowHeight: MAX_SNOW_HEIGHT }),
        [],
    );

    // Shared material
    const material = useMemo(
        () => new SnowSurfaceMaterial({
            snowColor: '#ebf3fa',
            roughness: 0.95,
            metalness: 0.0,
            flatShading: true,
            maxSnowHeight: MAX_SNOW_HEIGHT,
            // Push carved vertices below the planet surface so z-test hides them
            carveDepth: 1.0,
            // Show the inner wall too when the camera is inside a trail
            side: THREE.DoubleSide,
        }),
        [],
    );

    const chunkRefs = useRef<(THREE.Mesh | null)[]>([]);
    const chunkGeometries = useMemo(() => chunks.map((c) => c.geometry), [chunks]);

    // Per-chunk occlusion culling
    const updateOcclusion = useChunkOcclusionCulling({
        chunks: chunkGeometries,
        chunkRefs,
        occluderRadius: PLANET_OCCLUDER_RADIUS,
        // Hide the entire shell when the camera is inside the planet
        insideBehavior: 'hide',
    });

    const debugLoggedRef = useRef(0);
    useFrame(({ camera }) => {
        const uniforms = material.snowUniforms;
        const count = Math.min(impactHills.length, uniforms.uImpactHillCenterRadius.value.length);
        uniforms.uImpactHillCount.value = count;
        for (let i = 0; i < count; i++) {
            const hill = impactHills[i];
            uniforms.uImpactHillCenterRadius.value[i].set(hill.position.x, hill.position.y, hill.position.z, hill.radius);
            const heightIntensity = Math.max(0, Math.min(1, hill.height / (2 * 2.3) - 0.5));
            uniforms.uImpactHillParams.value[i].set(hill.height, heightIntensity, hill.thickness, 0);
        }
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
                    // Render after the planet so z-test compares against the planet depth
                    renderOrder={1}
                    receiveShadow
                    castShadow={false}
                />
            ))}
        </>
    );
}

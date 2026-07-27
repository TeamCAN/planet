import { useCallback, useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { injectToonLightingShader } from './injectToonLightingShader';
import { toonUniforms } from './toonUniforms';

interface ToonShadingManagerProps {
  enabled: boolean;
  bands: number;
  softness: number;
}

export default function ToonShadingManager({
  enabled,
  bands,
  softness,
}: ToonShadingManagerProps) {
  const scene = useThree((state) => state.scene);
  const frameRef = useRef(0);

  const setupMaterials = useCallback(() => {
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach(injectToonLightingShader);
    });
  }, [scene]);

  useEffect(() => {
    toonUniforms.enabled.value = enabled ? 1 : 0;
    toonUniforms.bands.value = bands;
    toonUniforms.softness.value = softness;
  }, [bands, enabled, softness]);

  useEffect(() => {
    setupMaterials();
    const timer = window.setTimeout(setupMaterials, 1500);
    return () => window.clearTimeout(timer);
  }, [setupMaterials]);

  useFrame(() => {
    frameRef.current += 1;
    if (frameRef.current % 30 === 0) setupMaterials();
  });

  return null;
}

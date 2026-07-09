import * as THREE from "three";
import { useEffect, useRef } from "react";
import { injectPlanetShader } from "@/features/graphic/modifiers/injectPlanetLightBounceShader";

// Injects the planet light-bounce shader into all meshes under groupRef, retrying
// on subsequent frames until the meshes have actually been mounted
export const usePlanetLightBounceShader = (
  groupRef: React.RefObject<THREE.Group>,
  altitude: number
) => {
  const hasApplied = useRef(false);

  useEffect(() => {
    const checkAndApply = () => {
      if (hasApplied.current || !groupRef.current) return;

      // Check whether any mesh children exist yet
      let hasMeshes = false;
      groupRef.current.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          hasMeshes = true;
        }
      });

      if (hasMeshes) {
        groupRef.current.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            if (Array.isArray(mesh.material)) {
              mesh.material.forEach(m => injectPlanetShader(m));
            } else {
              injectPlanetShader(mesh.material);
            }
          }
        });
        hasApplied.current = true;
      } else {
        // mesh가 아직 없으면 다음 프레임에만 다시 확인
        requestAnimationFrame(checkAndApply);
      }
    };

    requestAnimationFrame(checkAndApply);
  }, [altitude]);
};
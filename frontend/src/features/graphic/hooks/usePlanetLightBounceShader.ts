import * as THREE from "three";
import { useEffect, useRef } from "react";
import { injectPlanetShader } from "@/features/graphic/modifiers/injectPlanetLightBounceShader";

// Injects the planet light-bounce shader into all meshes under groupRef,
// retrying on the next frame until the meshes actually exist in the scene.
export const usePlanetLightBounceShader = (
  groupRef: React.RefObject<THREE.Group>,
  altitude: number
) => {
  const hasApplied = useRef(false);

  useEffect(() => {
    // Traverses the group looking for meshes; applies the shader once found,
    // otherwise schedules another attempt via requestAnimationFrame.
    const checkAndApply = () => {
      if (hasApplied.current || !groupRef.current) return;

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
import * as THREE from "three";
import { useLayoutEffect } from "react";
import { injectPlanetShader } from "@/features/graphic/shader/injectPlanetLightBounceShader";

export const usePlanetLightBounceShader = (
  groupRef: React.RefObject<THREE.Group>,
  altitude: number
) => {
  useLayoutEffect(() => {
    groupRef.current.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach(m => injectPlanetShader(m, altitude));
        } else {
          injectPlanetShader(mesh.material, altitude);
        }
      }
    });
  }, [altitude]);
}
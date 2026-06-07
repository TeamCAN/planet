import { useLayoutEffect, useRef, type RefObject } from 'react';
import { type World } from 'koota';
import { World as RapierWorld } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import * as THREE from 'three';
import { updatePlanetSnapSystem } from '@/core/systems/updatePlanetSnapSystem';

// 다른 컴포넌트가 렌더링될 수 있도록 지연 실행
export function usePlanetInitialSnap(
  groupRef: RefObject<THREE.Group>,
  world: World,
  rapierWorld: RapierWorld
) {
    const initialized = useRef(false);

    useLayoutEffect(() => {
      const handle = requestAnimationFrame(() => {
        if (!rapierWorld || !groupRef.current?.children[0]) return;
        
        const target = groupRef.current.children[0];
        const adjPos = updatePlanetSnapSystem(world, rapierWorld);
        target.position.copy(adjPos);
        initialized.current = true;
      });
  
      return () => cancelAnimationFrame(handle);
    }, [rapierWorld]);

    return initialized.current;
}
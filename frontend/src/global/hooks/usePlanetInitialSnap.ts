import { useLayoutEffect, type RefObject } from 'react';
import { type World } from 'koota';
import { World as RapierWorld } from "@dimforge/rapier3d-compat";
import * as THREE from 'three';
import { getPlanetSourcePosition, setPlanetSourcePosition } from '@/global/utils/planetSourcePositions';

// 다른 컴포넌트가 렌더링될 수 있도록 지연 실행
export function usePlanetInitialSnap(
  groupRef: RefObject<THREE.Group>,
  _world: World,
  rapierWorld: RapierWorld
) {
    // Wait one frame (so other components can render/position themselves) before
    // capturing the initial sourcePosition if it hasn't been set yet
    useLayoutEffect(() => {
      const handle = requestAnimationFrame(() => {
        if (!rapierWorld || !groupRef.current?.children[0]) return;

        const target = groupRef.current.children[0];
        if (!getPlanetSourcePosition(target)) {
          setPlanetSourcePosition(target, target.position.clone());
        }
      });
  
      return () => cancelAnimationFrame(handle);
    }, [groupRef, rapierWorld]);
}

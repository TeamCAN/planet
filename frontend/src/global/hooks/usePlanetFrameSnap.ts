import { useEffect, type RefObject } from 'react';
import * as THREE from 'three';
import type { World } from 'koota';
import { setPlanetSourcePosition } from '@/global/utils/planetSourcePositions';

// Updates the target's sourcePosition whenever the given position prop changes
export function usePlanetFrameSnap(
  groupRef: RefObject<THREE.Group>,
  position: [number, number, number] | undefined,
  _altitude: number,
  _world: World,
) {
  const [positionX, positionY, positionZ] = position ?? [0, 0, 0];

  useEffect(() => {
    if (!groupRef.current || !groupRef.current.children[0]) return;
    const target = groupRef.current.children[0];
    setPlanetSourcePosition(target, new THREE.Vector3(positionX, positionY, positionZ));
  }, [positionX, positionY, positionZ, _altitude, _world, groupRef]);
}

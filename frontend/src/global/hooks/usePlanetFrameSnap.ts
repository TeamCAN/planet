import { useEffect, type RefObject } from 'react';
import * as THREE from 'three';

// Updates the target's sourcePosition whenever the given position prop changes
export function usePlanetFrameSnap(
  groupRef: RefObject<THREE.Group>,
  position: [number, number, number] | undefined,
  _altitude: number,
  _world: any,
) {

  useEffect(() => {
    if (!groupRef.current || !groupRef.current.children[0]) return;
    const target = groupRef.current.children[0] as any;
    target.sourcePosition = new THREE.Vector3(...(position || [0, 0, 0]));
  }, [position, _altitude, _world, groupRef]);
}

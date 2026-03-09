import { updatePlanetSnapSystem } from '@/core/systems/updatePlanetSnapSystem';
import { useEffect, type RefObject } from 'react';
import * as THREE from 'three';

export function usePlanetFrameSnap(
  groupRef: RefObject<THREE.Group>,
  position: [number, number, number] | undefined,
  altitude: number,
  world: any,
  rapierWorld: any
) {

  useEffect(() => {
    if (!groupRef.current || !groupRef.current.children[0]) return;
    const target = groupRef.current.children[0] as any;
    target.sourcePosition = new THREE.Vector3(...(position || [0, 0, 0]));
    
    const expected = updatePlanetSnapSystem(world, rapierWorld);
    console.log(expected)
    
  }, [position, altitude, world, rapierWorld, groupRef]); 
}
import { PlanetTransform } from '@/core/traits/PlanetTransform';
import { ThreeRef } from '@/core/traits/ThreeRef';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export function usePlanetEntity(
  groupRef: React.RefObject<THREE.Group>,
  { world, position, altitude }: { world: any; position?: [number, number, number]; altitude: number }
) {
  const entityRef = useRef<any>(null);

  useEffect(() => {
    const target = groupRef.current?.children[0] as any;
    if (!target || !world) return;

    const initialPos = new THREE.Vector3(...(position || [0, 0, 0]));
    target.position.copy(initialPos);
    target.sourcePosition = initialPos.clone();

    entityRef.current = world.spawn(
      ThreeRef(target),
      PlanetTransform({ altitude })
    );

    return () => {
      if (entityRef.current) {
        world.remove(entityRef.current);
        entityRef.current = null;
      }
    };
  }, [world, groupRef, altitude]); 

  return entityRef;
}
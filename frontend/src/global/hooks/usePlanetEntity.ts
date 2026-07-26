import { PlanetTransform } from '@/core/traits/PlanetTransform';
import { ThreeRef } from '@/core/traits/ThreeRef';
import { ReceivesPlanetLightBounce } from '@/core/traits/ReceivesPlanetLightBounce';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';

// Spawns a koota entity for the planet-attached object and cleans it up on unmount
export function usePlanetEntity(
  groupRef: React.RefObject<THREE.Group>,
  { world, position, altitude }: { world: any; position?: [number, number, number]; altitude: number }
) {
  const entityRef = useRef<any>(null);

  useEffect(() => {
    const target = groupRef.current?.children[0] as any;
    if (!target || !world) return;

    // Set the initial world-space position and remember it as the source position
    const initialPos = new THREE.Vector3(...(position || [0, 0, 0]));
    target.position.copy(initialPos);
    target.sourcePosition = initialPos.clone();

    entityRef.current = world.spawn(
      ThreeRef(target),
      PlanetTransform({ altitude }),
      ReceivesPlanetLightBounce(),
    );

    // Remove the spawned entity from the world when the component unmounts
    return () => {
      if (entityRef.current) {
        world.remove(entityRef.current);
        entityRef.current = null;
      }
    };
  }, [world, groupRef, altitude]);

  return entityRef;
}

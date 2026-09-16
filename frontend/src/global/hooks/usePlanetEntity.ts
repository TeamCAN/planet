import { PlanetTransform } from '@/core/traits/PlanetTransform';
import { ThreeRef } from '@/core/traits/ThreeRef';
import { ReceivesPlanetLightBounce } from '@/core/traits/ReceivesPlanetLightBounce';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { Entity, World } from 'koota';
import { setPlanetSourcePosition } from '@/global/utils/planetSourcePositions';

// Spawns a koota entity for the planet-attached object and cleans it up on unmount
export function usePlanetEntity(
  groupRef: React.RefObject<THREE.Group>,
  { world, position, altitude }: { world: World; position?: [number, number, number]; altitude: number }
) {
  const entityRef = useRef<Entity | null>(null);
  const [positionX, positionY, positionZ] = position ?? [0, 0, 0];

  useEffect(() => {
    const target = groupRef.current?.children[0];
    if (!target || !world) return;

    // Set the initial world-space position and remember it as the source position
    const initialPos = new THREE.Vector3(positionX, positionY, positionZ);
    target.position.copy(initialPos);
    setPlanetSourcePosition(target, initialPos.clone());

    entityRef.current = world.spawn(
      ThreeRef(target),
      PlanetTransform({ altitude }),
      ReceivesPlanetLightBounce(),
    );

    // Remove the spawned entity from the world when the component unmounts
    return () => {
      if (entityRef.current) {
        entityRef.current.destroy();
        entityRef.current = null;
      }
    };
  }, [world, groupRef, positionX, positionY, positionZ, altitude]);

  return entityRef;
}

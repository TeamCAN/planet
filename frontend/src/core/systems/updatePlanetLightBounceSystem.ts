import { createAdded, type World } from 'koota';
import * as THREE from 'three';
import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { ThreeRef } from '@/core/traits/ThreeRef';
import { ReceivesPlanetLightBounce } from '@/core/traits/ReceivesPlanetLightBounce';
import { injectPlanetShader } from '@/features/graphic/modifiers/injectPlanetLightBounceShader';

const Added = createAdded();

export function updatePlanetLightBounceSystem(world: World): void {
  world
    .query(Added(ThreeRef, ReceivesPlanetLightBounce))
    .updateEach(([root]) => {
      if (!root) return;
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;

        const materials = Array.isArray(object.material)
          ? object.material
          : [object.material];
        materials.forEach((material) => {
          if ('isMeshStandardNodeMaterial' in material) {
            injectPlanetShader(material as MeshStandardNodeMaterial);
          }
        });
      });
    });
}

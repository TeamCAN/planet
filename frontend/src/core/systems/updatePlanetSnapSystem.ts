import { ThreeRef } from "@/core/traits/ThreeRef";
import { PlanetTransform } from "@/core/traits/PlanetTransform";
import { PhysicsService } from "@/global/utils/PhysicsService";
import { type World } from "koota";
import * as THREE from "three";
import { World as RapierWorld } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";

// Snaps objects with a PlanetTransform to the planet's surface at the configured altitude,
// and orients them so their local "up" faces away from the planet's center.
export const updatePlanetSnapSystem = (world: World, rapierWorld: RapierWorld | null) => {
  let expectedPos = new THREE.Vector3();

  world.query(PlanetTransform, ThreeRef).updateEach(([data, visual]) => {
    const targetObj = visual as THREE.Object3D;
    if (!targetObj) return;

    if (rapierWorld) {
      // Cache the original (pre-snap) source position on the object so we can re-derive it each frame
      const sourcePos = (targetObj as any).sourcePosition || new THREE.Vector3();
      (targetObj as any).sourcePosition = sourcePos;

      const surfacePos = PhysicsService.findPlanetSurfaceFromPosition(
        rapierWorld,
        sourcePos,
        data.altitude
      );

      if (surfacePos) {
        expectedPos.copy(surfacePos);
        targetObj.position.copy(expectedPos);
      }
    }

    // Rotate the object so it stands upright relative to the planet's surface normal
    const up = targetObj.position.clone().normalize();
    targetObj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
  });

  return expectedPos;
};

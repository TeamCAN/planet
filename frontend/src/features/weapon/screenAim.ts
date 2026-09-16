import * as THREE from "three";
import { Ray, type World as RapierWorld, type RigidBody } from "@dimforge/rapier3d-compat";
import type { World } from "koota";
import { EnemyRef } from "@/core/traits/EnemyRef";
import { ThreeRef } from "@/core/traits/ThreeRef";

// Enemies use visible geometry; surfaces, players and dummies use physics.
const RAY_GROUPS = (0x8000 << 16) | 0x0189;
const raycaster = new THREE.Raycaster();
raycaster.layers.enableAll();

export interface ScreenAim {
  origin: THREE.Vector3;
  direction: THREE.Vector3;
  point: THREE.Vector3;
  enemyId: string | null;
  cameraHit: ReturnType<RapierWorld["castRayAndGetNormal"]>;
}

export interface ScreenRect { left: number; top: number; width: number; height: number }

export function screenPointToNdc(x: number, y: number, canvas: ScreenRect, out: THREE.Vector2) {
  if (canvas.width <= 0 || canvas.height <= 0) return null;
  const nx = (x - canvas.left) / canvas.width;
  const ny = (y - canvas.top) / canvas.height;
  if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;
  return out.set(nx * 2 - 1, 1 - ny * 2);
}

/** Pick the closest actual surface under the displayed crosshair, not a body centre. */
export function resolveAimRay(world: World, physics: RapierWorld, origin: THREE.Vector3,
  direction: THREE.Vector3, range: number, excludeBody: RigidBody): ScreenAim {
  const cameraHit = physics.castRayAndGetNormal(new Ray(origin, direction), range,
    true, undefined, RAY_GROUPS, undefined, excludeBody);
  let distance = cameraHit?.timeOfImpact ?? range;
  let enemyId: string | null = null;
  raycaster.set(origin, direction);
  raycaster.near = 0;
  raycaster.far = distance;
  world.query(EnemyRef, ThreeRef).updateEach(([enemy, model]) => {
    if (!model.visible || enemy.hp <= 0) return;
    model.updateWorldMatrix(true, true);
    const hit = raycaster.intersectObject(model, true).find(hit => {
      let object: THREE.Object3D | null = hit.object;
      while (object) {
        if (!object.visible) return false;
        object = object.parent;
      }
      return true;
    });
    if (hit && hit.distance < distance) {
      distance = hit.distance;
      enemyId = enemy.id;
      raycaster.far = distance;
    }
  });
  return { origin: origin.clone(), direction: direction.clone(),
    point: origin.clone().addScaledVector(direction, distance), enemyId, cameraHit };
}

export function resolveScreenAim(world: World, physics: RapierWorld, camera: THREE.Camera,
  ndc: THREE.Vector2, range: number, excludeBody: RigidBody): ScreenAim {
  camera.updateWorldMatrix(true, false);
  raycaster.setFromCamera(ndc, camera);
  // Keep arguments independent of the scratch ray reused by resolveAimRay.
  return resolveAimRay(world, physics, raycaster.ray.origin.clone(),
    raycaster.ray.direction.clone(), range, excludeBody);
}

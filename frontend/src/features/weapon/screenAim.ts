import { castStaticObjectRay } from '@/features/planet/objects/rendering/staticObjectQueries';
import * as THREE from "three";
import { Ray, type World as RapierWorld, type RigidBody, type RayIntersection } from "@dimforge/rapier3d-compat";
import type { World } from "koota";
import { EnemyRef } from "@/core/traits/EnemyRef";
import { ThreeRef } from "@/core/traits/ThreeRef";
import { beginCpuSection, endCpuSection, recordCpuCounter } from '@/global/utils/cpuFrameProfiler';
import { AimTargetIndex, measureAimTarget, type AimTarget } from './aimTargetIndex';

// Enemies use visible geometry; surfaces, players and dummies use physics.
const RAY_GROUPS = (0x8000 << 16) | 0x0189;
const raycaster = new THREE.Raycaster();
raycaster.layers.enableAll();
const intersections: THREE.Intersection[] = [];
const aimCache: { world: World; physics: RapierWorld; range: number; excludeBody: RigidBody; result: ScreenAim }[] = [];
let cacheActive = false;
let targetIndex: { world: World; index: AimTargetIndex } | null = null;

// pose 변경이 없는 동기 ADS·beam·발사 구간 안에서만 결과 공유
export function beginAimQueryBatch(): void { aimCache.length = 0; targetIndex = null; cacheActive = true; }
export function endAimQueryBatch(): void { aimCache.length = 0; targetIndex = null; cacheActive = false; }
export function invalidateAimQueryBatch(): void { aimCache.length = 0; targetIndex = null; }

export interface ScreenAim {
  origin: THREE.Vector3;
  direction: THREE.Vector3;
  point: THREE.Vector3;
  enemyId: string | null;
  obstacleHit?: RayIntersection | null;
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
  if (cacheActive) {
    const cached = aimCache.find(entry => entry.world === world && entry.physics === physics && entry.range === range
      && entry.excludeBody === excludeBody && entry.result.origin.equals(origin) && entry.result.direction.equals(direction));
    if (cached) { recordCpuCounter('Aim cache hits', 1); return cached.result; }
  }
  const scope = beginCpuSection('Aim resolve');
  try {
    recordCpuCounter('Aim physics casts', 1);
    let cameraHit = physics.castRayAndGetNormal(new Ray(origin, direction), range,
      true, undefined, RAY_GROUPS, undefined, excludeBody);
    const obstacleHit = castStaticObjectRay(physics, new Ray(origin, direction), cameraHit?.timeOfImpact ?? range);
    if (obstacleHit) cameraHit = null;
    let distance = obstacleHit?.timeOfImpact ?? cameraHit?.timeOfImpact ?? range;
    let enemyId: string | null = null;
    raycaster.set(origin, direction);
    raycaster.near = 0;
    raycaster.far = distance;
    if (!cacheActive || targetIndex?.world !== world) {
      const targets: AimTarget[] = [];
      world.query(EnemyRef, ThreeRef).updateEach(([enemy, model]) => {
        if (!model.visible || enemy.hp <= 0) return;
        targets.push({ id: enemy.id, model, bounds: measureAimTarget(model), order: targets.length });
      });
      targetIndex = { world, index: new AimTargetIndex(targets) };
      recordCpuCounter('Aim indexed targets', targets.length);
    }
    for (const target of targetIndex.index.query(raycaster.ray, distance)) {
      const model = target.model;
      recordCpuCounter('Aim enemy candidates', 1);
      recordCpuCounter('Aim exact mesh tests', 1);
      intersections.length = 0;
      const hit = raycaster.intersectObject(model, true, intersections).find(hit => {
        let object: THREE.Object3D | null = hit.object;
        while (object) {
          if (!object.visible) return false;
          object = object.parent;
        }
        return true;
      });
      if (hit && hit.distance < distance) {
        distance = hit.distance;
        enemyId = target.id;
        raycaster.far = distance;
      }
    }
    const result = { origin: origin.clone(), direction: direction.clone(),
      point: origin.clone().addScaledVector(direction, distance), enemyId, cameraHit, obstacleHit };
    if (cacheActive && aimCache.length < 8) aimCache.push({ world, physics, range, excludeBody, result });
    return result;
  } finally { if (!cacheActive) targetIndex = null; endCpuSection(scope); }
}

export function resolveScreenAim(world: World, physics: RapierWorld, camera: THREE.Camera,
  ndc: THREE.Vector2, range: number, excludeBody: RigidBody): ScreenAim {
  camera.updateWorldMatrix(true, false);
  raycaster.setFromCamera(ndc, camera);
  // Keep arguments independent of the scratch ray reused by resolveAimRay.
  return resolveAimRay(world, physics, raycaster.ray.origin.clone(),
    raycaster.ray.direction.clone(), range, excludeBody);
}

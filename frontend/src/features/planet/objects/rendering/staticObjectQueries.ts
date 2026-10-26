import { Ray as ThreeRay, Sphere, Vector3 } from 'three';
import type { ColliderDesc, Ray, RayIntersection, World } from '@dimforge/rapier3d-compat';
import { StaticSphereIndex } from '@/global/utils/staticSphereIndex';
import { useBrokenObstacleStore } from '../stores/useBrokenObstacleStore';
import type { ObjectColliderDefinition } from './ObjectColliderStreamingContext';

class StaticObjectQueries {
  readonly definitions = new Set<ObjectColliderDefinition>();
  private index: StaticSphereIndex<ObjectColliderDefinition> | null = null;
  private readonly descriptors = new WeakMap<ObjectColliderDefinition, ColliderDesc>();
  private readonly candidates: ObjectColliderDefinition[] = [];
  private readonly ray = new ThreeRay();

  register(definitions: readonly ObjectColliderDefinition[]): () => void {
    definitions.forEach(definition => this.definitions.add(definition)); this.index = null;
    return () => { definitions.forEach(definition => this.definitions.delete(definition)); this.index = null; };
  }

  castRay(ray: Ray, maxDistance: number): RayIntersection | null {
    this.index ??= new StaticSphereIndex([...this.definitions], definition =>
      new Sphere(new Vector3(...definition.position), definition.radius));
    this.ray.origin.copy(ray.origin); this.ray.direction.copy(ray.dir).normalize();
    // Broad phase uses world distances; exact Rapier shape tests retain ray parameter units.
    const rayLength = Math.hypot(ray.dir.x, ray.dir.y, ray.dir.z);
    if (rayLength === 0) return null;
    this.index.queryRay(this.ray, maxDistance * rayLength, this.candidates);
    let closest: RayIntersection | null = null;
    const broken = useBrokenObstacleStore.getState().brokenUntil;
    for (const definition of this.candidates) {
      if (definition.id != null && definition.id in broken) continue;
      let descriptor = this.descriptors.get(definition);
      if (!descriptor) { descriptor = definition.descriptor(); this.descriptors.set(definition, descriptor); }
      const hit = descriptor.shape.castRayAndGetNormal(ray, descriptor.translation, descriptor.rotation,
        closest?.timeOfImpact ?? maxDistance, true);
      if (hit && hit.timeOfImpact <= (closest?.timeOfImpact ?? maxDistance)) closest = hit;
    }
    return closest;
  }
}

const queries = new WeakMap<World, StaticObjectQueries>();

/** Query descriptors stay available outside the active physics streaming radius. */
export function registerStaticObjectQueries(world: World, definitions: readonly ObjectColliderDefinition[]): () => void {
  let registry = queries.get(world);
  if (!registry) { registry = new StaticObjectQueries(); queries.set(world, registry); }
  const unregister = registry.register(definitions);
  return () => {
    unregister();
    if (registry.definitions.size === 0 && queries.get(world) === registry) queries.delete(world);
  };
}

export function castStaticObjectRay(world: World, ray: Ray, maxDistance: number): RayIntersection | null {
  return queries.get(world)?.castRay(ray, maxDistance) ?? null;
}

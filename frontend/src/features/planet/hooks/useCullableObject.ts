import { useContext, useLayoutEffect, type RefObject } from 'react';
import { useWorld } from 'koota/react';
import type * as THREE from 'three';
import { Cullable, type CullingInsideBehavior } from '@/core/traits/Cullable';
import {
  createObjectCullingTarget,
  createGeometryCullingTarget,
  createInstancedCullingTarget,
  createTransformTrackedCullingTarget,
} from '@/core/systems/updateCullingSystem';
import { PlanetCullingContext } from '@/features/planet/culling/PlanetCullingContext';

interface CullableObjectOptions {
  readonly insideBehavior: CullingInsideBehavior;
  readonly isEnabled?: () => boolean;
  readonly frustumCulling?: boolean;
  readonly viewRole?: 'main' | 'shadow';
}

export function useCullableGeometry(
  objectRef: RefObject<THREE.Object3D | null>,
  geometry: THREE.BufferGeometry,
  options: CullableObjectOptions,
): void {
  const world = useWorld();
  const context = useContext(PlanetCullingContext);

  useLayoutEffect(() => {
    const object = objectRef.current;
    const coordinateRoot = context?.coordinateRoot;
    if (!object || !coordinateRoot) return;

    const entity = world.spawn(Cullable(createGeometryCullingTarget(
      object,
      coordinateRoot,
      geometry,
      {
        occluderRadius: context.occluderRadius,
        insideBehavior: options.insideBehavior,
        isEnabled: options.isEnabled,
        frustumCulling: options.frustumCulling,
      },
    )));
    return () => entity.destroy();
  }, [context, geometry, objectRef, options.insideBehavior, options.isEnabled, options.frustumCulling, world]);
}

export function useCullableObject(
  objectRef: RefObject<THREE.Object3D | null>,
  options: CullableObjectOptions,
): void {
  const world = useWorld();
  const context = useContext(PlanetCullingContext);

  useLayoutEffect(() => {
    const object = objectRef.current;
    const coordinateRoot = context?.coordinateRoot;
    if (!object || !coordinateRoot) return;

    const entity = world.spawn(Cullable(createObjectCullingTarget(
      object,
      coordinateRoot,
      {
        occluderRadius: context.occluderRadius,
        insideBehavior: options.insideBehavior,
        isEnabled: options.isEnabled,
      },
    )));
    return () => entity.destroy();
  }, [context, objectRef, options.insideBehavior, options.isEnabled, world]);
}

export function useTransformTrackedCullableObject(
  objectRef: RefObject<THREE.Object3D | null>,
  options: CullableObjectOptions,
): void {
  const world = useWorld();
  const context = useContext(PlanetCullingContext);

  useLayoutEffect(() => {
    const object = objectRef.current;
    const coordinateRoot = context?.coordinateRoot;
    if (!object || !coordinateRoot) return;

    const entity = world.spawn(Cullable(createTransformTrackedCullingTarget(
      object,
      coordinateRoot,
      {
        occluderRadius: context.occluderRadius,
        insideBehavior: options.insideBehavior,
        isEnabled: options.isEnabled,
      },
    )));
    return () => entity.destroy();
  }, [context, objectRef, options.insideBehavior, options.isEnabled, world]);
}

export function useCullableInstancedMeshes(
  objectRefs: RefObject<(THREE.InstancedMesh | null)[]>,
  matrices: readonly THREE.Matrix4[],
  enabled: boolean,
  options: CullableObjectOptions,
): void {
  const world = useWorld();
  const context = useContext(PlanetCullingContext);

  useLayoutEffect(() => {
    const coordinateRoot = context?.coordinateRoot;
    if (!enabled || !coordinateRoot) return;

    const objects = objectRefs.current.filter(
      (object): object is THREE.InstancedMesh => object !== null,
    );
    if (objects.length === 0) return;
    const entity = world.spawn(Cullable(createInstancedCullingTarget(
      objects,
      coordinateRoot,
      matrices,
      {
        occluderRadius: context.occluderRadius,
        insideBehavior: options.insideBehavior,
        isEnabled: options.isEnabled,
        viewRole: options.viewRole,
      },
    )));
    return () => entity.destroy();
  }, [context, enabled, matrices, objectRefs, options.insideBehavior, options.isEnabled, options.viewRole, world]);
}

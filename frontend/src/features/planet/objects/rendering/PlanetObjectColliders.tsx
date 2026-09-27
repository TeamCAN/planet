import { useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { CapsuleCollider, ConvexHullCollider, RigidBody } from '@react-three/rapier';
import {
  createPlanetInstanceMatrices,
  type PlanetInstanceTransform,
} from '@/global/components/canvas/helpers/planetInstanceTransforms';
import { COLLISION_GROUPS } from '@/global/constants';
import { ColliderDesc } from '@dimforge/rapier3d-compat';
import { useObjectColliderRegistration } from './ObjectColliderStreamingContext';
import { getRockColliderHull } from './rockColliderHull';

interface ColliderBatchProps {
  readonly instances: readonly PlanetInstanceTransform[];
  readonly scale?: number | readonly [number, number, number];
  readonly altitude?: number;
  readonly alignToSurfaceNormal?: boolean;
}

interface RockColliderBatchProps extends ColliderBatchProps {
  readonly geometry: THREE.BufferGeometry;
}

interface TreeColliderBatchProps extends ColliderBatchProps {
  readonly trunkGeometry: THREE.BufferGeometry;
}

interface ColliderTransform {
  readonly id?: string;
  readonly position: [number, number, number];
  readonly quaternion: [number, number, number, number];
  readonly scale: [number, number, number];
}

function createColliderTransforms(props: ColliderBatchProps): ColliderTransform[] {
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();

  return createPlanetInstanceMatrices(props).map((matrix, index) => {
    matrix.decompose(position, quaternion, scale);
    return {
      id: props.instances[index].id,
      position: position.toArray(),
      quaternion: quaternion.toArray(),
      scale: scale.toArray(),
    };
  });
}

export function RockColliderBatch({
  geometry,
  instances,
  scale,
  altitude,
  alignToSurfaceNormal,
}: RockColliderBatchProps) {
  const register = useObjectColliderRegistration();
  const vertices = geometry.getAttribute('position').array;
  const transforms = useMemo(
    () => createColliderTransforms({ instances, scale, altitude, alignToSurfaceNormal }),
    [alignToSurfaceNormal, altitude, instances, scale],
  );

  useLayoutEffect(() => {
    if (!register) return;
    // Hull construction is lazy: distant rock variants need no physics work.
    return register(transforms.map((transform) => ({
      id: transform.id,
      position: transform.position,
      radius: (() => {
        if (!geometry.boundingSphere) geometry.computeBoundingSphere();
        return ((geometry.boundingSphere?.radius ?? 0)
          + (geometry.boundingSphere?.center.length() ?? 0)) * Math.max(...transform.scale);
      })(),
      descriptor: () => {
        const hull = getRockColliderHull(geometry);
        const scaled = Float32Array.from(hull.vertices, (value, index) =>
          value * transform.scale[index % 3]);
        const descriptor = ColliderDesc.convexMesh(scaled, hull.indices);
        if (!descriptor) throw new Error('Failed to create rock collider hull');
        const [x, y, z, w] = transform.quaternion;
        return descriptor.setTranslation(...transform.position).setRotation({ x, y, z, w });
      },
    })));
  }, [geometry, register, transforms]);

  if (register) return null;

  return (
    <RigidBody type="fixed" colliders={false} name="procedural-rock-colliders">
      {transforms.map((transform, index) => (
        <ConvexHullCollider
          key={index}
          args={[vertices]}
          position={transform.position}
          quaternion={transform.quaternion}
          scale={transform.scale}
          collisionGroups={COLLISION_GROUPS.OBSTACLE}
        />
      ))}
    </RigidBody>
  );
}

function measureTrunkCapsule(geometry: THREE.BufferGeometry) {
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  if (!bounds) return { centerY: 0.5, halfHeight: 0.25, radius: 0.25 };

  const height = Math.max(0.01, bounds.max.y - bounds.min.y);
  const lowerTrunkLimit = bounds.min.y + height * 0.1;
  const positions = geometry.getAttribute('position');
  let lowerRadius = 0;
  for (let index = 0; index < positions.count; index += 1) {
    if (positions.getY(index) > lowerTrunkLimit) continue;
    lowerRadius = Math.max(lowerRadius, Math.hypot(positions.getX(index), positions.getZ(index)));
  }

  const radius = Math.max(0.1, lowerRadius * 0.7);
  const colliderHeight = Math.max(radius * 2, height * 0.7);
  return {
    centerY: bounds.min.y + colliderHeight * 0.5,
    halfHeight: Math.max(0.01, colliderHeight * 0.5 - radius),
    radius,
  };
}

export function TreeColliderBatch({
  trunkGeometry,
  instances,
  scale,
  altitude,
  alignToSurfaceNormal,
}: TreeColliderBatchProps) {
  const register = useObjectColliderRegistration();
  const capsule = useMemo(() => measureTrunkCapsule(trunkGeometry), [trunkGeometry]);
  const transforms = useMemo(() => {
    const localCenter = new THREE.Vector3(0, capsule.centerY, 0);
    return createPlanetInstanceMatrices({ instances, scale, altitude, alignToSurfaceNormal }).map((matrix, index) => {
      const position = localCenter.clone().applyMatrix4(matrix);
      const quaternion = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      matrix.decompose(new THREE.Vector3(), quaternion, scale);
      return {
        id: instances[index].id,
        position: position.toArray(),
        quaternion: quaternion.toArray(),
        scale: scale.toArray(),
      } satisfies ColliderTransform;
    });
  }, [alignToSurfaceNormal, altitude, capsule.centerY, instances, scale]);

  useLayoutEffect(() => {
    if (!register) return;
    return register(transforms.map((transform) => ({
      id: transform.id,
      position: transform.position,
      radius: (capsule.halfHeight + capsule.radius) * Math.max(...transform.scale),
      descriptor: () => {
        const [x, y, z, w] = transform.quaternion;
        // Match the existing CapsuleCollider argument scaling.
        return ColliderDesc.capsule(
          capsule.halfHeight * transform.scale[0],
          capsule.radius * transform.scale[1],
        ).setTranslation(...transform.position).setRotation({ x, y, z, w });
      },
    })));
  }, [capsule, register, transforms]);

  if (register) return null;

  return (
    <RigidBody type="fixed" colliders={false} name="procedural-tree-colliders">
      {transforms.map((transform, index) => (
        <CapsuleCollider
          key={index}
          args={[capsule.halfHeight, capsule.radius]}
          position={transform.position}
          quaternion={transform.quaternion}
          scale={transform.scale}
          collisionGroups={COLLISION_GROUPS.OBSTACLE}
        />
      ))}
    </RigidBody>
  );
}

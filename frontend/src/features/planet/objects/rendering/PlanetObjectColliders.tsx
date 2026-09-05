import { useMemo } from 'react';
import * as THREE from 'three';
import { CapsuleCollider, ConvexHullCollider, RigidBody } from '@react-three/rapier';
import {
  createPlanetInstanceMatrices,
  type PlanetInstanceTransform,
} from '@/global/components/canvas/helpers/planetInstanceTransforms';
import { COLLISION_GROUPS } from '@/global/constants';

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
  readonly position: [number, number, number];
  readonly quaternion: [number, number, number, number];
  readonly scale: [number, number, number];
}

function createColliderTransforms(props: ColliderBatchProps): ColliderTransform[] {
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();

  return createPlanetInstanceMatrices(props).map((matrix) => {
    matrix.decompose(position, quaternion, scale);
    return {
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
  const vertices = geometry.getAttribute('position').array;
  const transforms = useMemo(
    () => createColliderTransforms({ instances, scale, altitude, alignToSurfaceNormal }),
    [alignToSurfaceNormal, altitude, instances, scale],
  );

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
  const capsule = useMemo(() => measureTrunkCapsule(trunkGeometry), [trunkGeometry]);
  const transforms = useMemo(() => {
    const localCenter = new THREE.Vector3(0, capsule.centerY, 0);
    return createPlanetInstanceMatrices({ instances, scale, altitude, alignToSurfaceNormal }).map((matrix) => {
      const position = localCenter.clone().applyMatrix4(matrix);
      const quaternion = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      matrix.decompose(new THREE.Vector3(), quaternion, scale);
      return {
        position: position.toArray(),
        quaternion: quaternion.toArray(),
        scale: scale.toArray(),
      } satisfies ColliderTransform;
    });
  }, [alignToSurfaceNormal, altitude, capsule.centerY, instances, scale]);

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

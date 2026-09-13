import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CapsuleCollider, ConvexHullCollider, RigidBody } from '@react-three/rapier';
import {
  createPlanetInstanceMatrices,
  type PlanetInstanceTransform,
} from '@/global/components/canvas/helpers/planetInstanceTransforms';
import { COLLISION_GROUPS } from '@/global/constants';
import { planetSettings } from '@/features/planet/constants';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { useSpawnStore } from '@/features/spawn/stores/useSpawnStore';

const INITIAL_COLLIDER_DISTANCE = 140;
const ACTIVE_COLLIDER_DISTANCE = 170;
const RELEASE_COLLIDER_DISTANCE = 230;
const STREAM_UPDATE_INTERVAL = 0.25;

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

interface ActiveColliderTransform {
  readonly sourceIndex: number;
  readonly transform: ColliderTransform;
}

function getAnchorDirection(): [number, number, number] {
  const playerPosition = usePlayerStatsStore.getState().position;
  const source = Math.hypot(...playerPosition) > planetSettings.radius * 0.5
    ? playerPosition
    : useSpawnStore.getState().physicsAnchor;
  const inverseLength = 1 / Math.max(0.0001, Math.hypot(...source));
  return [
    source[0] * inverseLength,
    source[1] * inverseLength,
    source[2] * inverseLength,
  ];
}

function isWithinSurfaceDistance(
  transform: ColliderTransform,
  anchor: readonly [number, number, number],
  distance: number,
): boolean {
  const [x, y, z] = transform.position;
  const inverseLength = 1 / Math.max(0.0001, Math.hypot(x, y, z));
  const dot = (x * anchor[0] + y * anchor[1] + z * anchor[2]) * inverseLength;
  return dot >= Math.cos(distance / planetSettings.radius);
}

function selectInitialColliderIndices(transforms: readonly ColliderTransform[]): number[] {
  const anchor = getAnchorDirection();
  const selected: number[] = [];
  for (let index = 0; index < transforms.length; index++) {
    if (isWithinSurfaceDistance(transforms[index], anchor, INITIAL_COLLIDER_DISTANCE)) {
      selected.push(index);
    }
  }
  return selected;
}

function useStreamedColliderTransforms(
  transforms: readonly ColliderTransform[],
): readonly ActiveColliderTransform[] {
  const [activeIndices, setActiveIndices] = useState(() => selectInitialColliderIndices(transforms));
  const activeSetRef = useRef(new Set(activeIndices));
  const elapsedRef = useRef(0);

  useFrame((_, delta) => {
    elapsedRef.current += delta;
    if (elapsedRef.current < STREAM_UPDATE_INTERVAL) return;
    elapsedRef.current = 0;

    const anchor = getAnchorDirection();
    const next: number[] = [];
    for (let index = 0; index < transforms.length; index++) {
      const distance = activeSetRef.current.has(index)
        ? RELEASE_COLLIDER_DISTANCE
        : ACTIVE_COLLIDER_DISTANCE;
      if (isWithinSurfaceDistance(transforms[index], anchor, distance)) next.push(index);
    }
    if (
      next.length === activeSetRef.current.size
      && next.every((index) => activeSetRef.current.has(index))
    ) return;

    activeSetRef.current = new Set(next);
    setActiveIndices(next);
  });

  return useMemo(
    () => activeIndices.flatMap((index) => {
      const transform = transforms[index];
      return transform ? [{ sourceIndex: index, transform }] : [];
    }),
    [activeIndices, transforms],
  );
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
  const activeTransforms = useStreamedColliderTransforms(transforms);

  if (activeTransforms.length === 0) return null;

  return (
    <RigidBody type="fixed" colliders={false} name="procedural-rock-colliders">
      {activeTransforms.map(({ sourceIndex, transform }) => (
        <ConvexHullCollider
          key={sourceIndex}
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
  const activeTransforms = useStreamedColliderTransforms(transforms);

  if (activeTransforms.length === 0) return null;

  return (
    <RigidBody type="fixed" colliders={false} name="procedural-tree-colliders">
      {activeTransforms.map(({ sourceIndex, transform }) => (
        <CapsuleCollider
          key={sourceIndex}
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

import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { Sphere, Vector3 } from 'three';
import { useCameraStore } from '@/features/camera/stores/useCameraStore';
import { setCpuGauge } from '@/global/utils/cpuFrameProfiler';
import { selectIceEvictions, type ResidentIceChunk } from './icePlateEviction';

// 시야 밖에서도 플레이어·수면 중인 동적 물체의 지지 범위를 보존
export function IcePlateResidency({ chunks, pinned, onEvict }: {
  chunks: readonly ResidentIceChunk[]; pinned: readonly number[]; onEvict: (indices: number[]) => void;
}) {
  const { world } = useRapier();
  const elapsed = useRef(0);
  useFrame((_, delta) => {
    elapsed.current += delta;
    if (elapsed.current < 0.5) return;
    elapsed.current = 0;
    const camera = useCameraStore.getState().basicCameraRef;
    if (!camera) return;
    const supports = [new Sphere(camera.position.clone(), 305)];
    world.forEachRigidBody(body => {
      if (body.isFixed()) return;
      for (let i = 0; i < body.numColliders(); i++) {
        const collider = body.collider(i);
        const shape = collider.shape as { radius?: number; halfHeight?: number; halfExtents?: { x: number; y: number; z: number }; vertices?: Float32Array };
        let radius = Infinity;
        if (typeof shape.radius === 'number') radius = shape.radius + (shape.halfHeight ?? 0);
        else if (shape.halfExtents) radius = Math.hypot(shape.halfExtents.x, shape.halfExtents.y, shape.halfExtents.z);
        else if (shape.vertices) {
          radius = 0;
          for (let v = 0; v < shape.vertices.length; v += 3) radius = Math.max(radius, Math.hypot(shape.vertices[v], shape.vertices[v + 1], shape.vertices[v + 2]));
        }
        const position = collider.translation();
        supports.push(new Sphere(new Vector3(position.x, position.y, position.z), radius + 205));
      }
    });
    const evict = selectIceEvictions(chunks, supports, pinned);
    setCpuGauge('iceResidentChunks', chunks.length);
    if (evict.length) onEvict(evict);
  });
  return null;
}

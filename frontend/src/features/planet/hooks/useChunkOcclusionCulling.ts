import { useContext, useMemo } from 'react';
import * as THREE from 'three';
import { LevaContext } from '@/global/components/canvas/helpers/LevaContext';
import { useCameraStore } from '@/features/camera/stores/useCameraStore';

export type InsideBehavior = 'hide' | 'show';

interface ChunkOcclusionCullingOptions {
  chunks: THREE.BufferGeometry[];
  chunkRefs: React.MutableRefObject<(THREE.Mesh | null)[]>;
  occluderRadius: number;
  insideBehavior: InsideBehavior;
}

// Cesium 방식 horizon culling을 위한 chunk별 occludee point 계산
function computeOccludeePoint(
  positions: Float32Array,
  count: number,
  direction: THREE.Vector3,
  R: number,
): THREE.Vector3 {
  const RR = R * R;
  let maxMag = R;

  for (let i = 0; i < count; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];

    const magSq = x * x + y * y + z * z;
    if (magSq < RR) continue;

    const vDotD = x * direction.x + y * direction.y + z * direction.z;
    if (vDotD <= 0) continue;

    const crossSq = magSq - vDotD * vDotD;
    const denom = R * vDotD - Math.sqrt(crossSq) * Math.sqrt(magSq - RR);
    if (denom <= 0) continue;

    const mag = (RR * Math.sqrt(magSq)) / denom;
    if (mag > maxMag) maxMag = mag;
  }

  return direction.clone().multiplyScalar(maxMag);
}

// 카메라 C에서 점 E가 반경 R 구(원점 중심)에 의해 가려지는지
function isPointHorizonCulled(
  camera: THREE.Vector3,
  occludee: THREE.Vector3,
  R: number,
): boolean {
  const cMagSq = camera.dot(camera);
  const RR = R * R;
  if (cMagSq <= RR) return false;

  const eMagSq = occludee.dot(occludee);
  if (eMagSq < RR) return true;

  const ce = camera.dot(occludee);
  if (ce >= RR) return false;

  const diff = ce - RR;
  return diff * diff > (cMagSq - RR) * (eMagSq - RR);
}

// Hook that hides mesh chunks occluded behind a spherical occluder (e.g. the planet), using horizon culling
export function useChunkOcclusionCulling({
  chunks,
  chunkRefs,
  occluderRadius,
  insideBehavior,
}: ChunkOcclusionCullingOptions) {
  const chunkOccludees = useMemo(() => {
    return chunks.map((chunkGeo) => {
      if (!chunkGeo.boundingSphere) chunkGeo.computeBoundingSphere();
      const center = chunkGeo.boundingSphere!.center;
      const direction = center.clone().normalize();
      const positions = chunkGeo.attributes.position.array as Float32Array;
      const count = chunkGeo.attributes.position.count;
      return computeOccludeePoint(positions, count, direction, occluderRadius);
    });
  }, [chunks, occluderRadius]);

  const { debugCamera, showCulling } = useContext(LevaContext);

  // Returns an update function to call each frame: toggles chunk mesh visibility based on camera position
  return (sceneCamera: THREE.Camera) => {
    const basicCamera = useCameraStore.getState().basicCameraRef;
    const referenceCamera = showCulling && debugCamera && basicCamera ? basicCamera : sceneCamera;
    const camPos = referenceCamera.position;
    const isInside = camPos.dot(camPos) < occluderRadius * occluderRadius;

    for (let i = 0; i < chunks.length; i++) {
      const mesh = chunkRefs.current[i];
      if (!mesh) continue;

      if (isInside) {
        mesh.visible = insideBehavior === 'show';
        continue;
      }

      mesh.visible = !isPointHorizonCulled(camPos, chunkOccludees[i], occluderRadius);
    }
  };
}
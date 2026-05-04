import { useContext, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { LevaContext } from '@/global/components/canvas/helpers/LevaProvider';
import { useCameraStore } from '@/features/camera/stores/useCameraStore';

export type InsideBehavior = 'hide' | 'show';

interface ChunkOcclusionCullingOptions {
  chunks: THREE.BufferGeometry[];
  chunkRefs: React.MutableRefObject<(THREE.Mesh | null)[]>;
  occluderRadius: number;
  insideBehavior: InsideBehavior;
}

export function useChunkOcclusionCulling({
  chunks,
  chunkRefs,
  occluderRadius,
  insideBehavior,
}: ChunkOcclusionCullingOptions) {
  const chunkBounds = useMemo(() => {
    return chunks.map((chunkGeo) => {
      if (!chunkGeo.boundingSphere) chunkGeo.computeBoundingSphere();
      const sphere = chunkGeo.boundingSphere!;
      return { center: sphere.center.clone(), radius: sphere.radius };
    });
  }, [chunks]);

  const tmp = useRef({
    camToPlanet: new THREE.Vector3(),
    camToChunk: new THREE.Vector3(),
    camToChunkDir: new THREE.Vector3(),
    closest: new THREE.Vector3(),
    origin: new THREE.Vector3(0, 0, 0),
  });

  const { debugCamera, showCulling } = useContext(LevaContext);

  return (sceneCamera: THREE.Camera) => {
    const basicCamera = useCameraStore.getState().basicCameraRef;
    const referenceCamera = showCulling && debugCamera && basicCamera ? basicCamera : sceneCamera;

    const { camToPlanet, camToChunk, camToChunkDir, closest, origin } = tmp.current;
    camToPlanet.subVectors(origin, referenceCamera.position);
    const camDist = camToPlanet.length();
    const isInside = camDist < occluderRadius;

    for (let i = 0; i < chunks.length; i++) {
      const mesh = chunkRefs.current[i];
      if (!mesh) continue;

      if (isInside) {
        mesh.visible = insideBehavior === 'show';
        continue;
      }

      const bounds = chunkBounds[i];
      camToChunk.copy(bounds.center).sub(referenceCamera.position);
      camToChunkDir.copy(camToChunk).normalize();

      let occluded = false;
      const t = camToPlanet.dot(camToChunkDir);
      if (t > 0) {
        const camToChunkLen = camToChunk.length();
        closest.copy(referenceCamera.position).addScaledVector(camToChunkDir, t);
        const minDist = closest.distanceTo(origin);

        if (minDist < occluderRadius) {
          const halfChord = Math.sqrt(occluderRadius ** 2 - minDist ** 2);
          const tEnter = t - halfChord;
          if (camToChunkLen - bounds.radius > tEnter) {
            occluded = true;
          }
        }
      }

      mesh.visible = !occluded;
    }
  };
}

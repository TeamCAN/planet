import { useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
import { updateCullingSystem } from '@/core/systems/updateCullingSystem';
import { useCameraStore } from '@/features/camera/stores/useCameraStore';
import { useLevaRuntimeStore } from '@/global/stores/useLevaRuntimeStore';
import { PlanetCullingContext } from './PlanetCullingContext';
import { isCpuFrameProfilerActive, recordCpuSection } from '@/global/utils/cpuFrameProfiler';
import { PlanetCullingDebugOverlay } from './PlanetCullingDebugOverlay';
import { isObjectHierarchyVisible } from '@/global/utils/objectHierarchyVisible';

export const CULLING_PREPARE_FRAME_PRIORITY = -2;
const CULLING_FRAME_PRIORITY = -1;
export const PLANET_VISIBILITY_MAX_STALE_MS = 75;
export const PLANET_VISIBILITY_MOVE_DISTANCE_SQ = 1;

interface PlanetCullingRootProps {
  readonly children: ReactNode;
  readonly occluderRadius: number;
  readonly enabled?: boolean;
}

export function PlanetCullingRoot({
  children,
  occluderRadius,
  enabled = true,
}: PlanetCullingRootProps) {
  const [coordinateRoot, setCoordinateRoot] = useState<THREE.Group | null>(null);
  const handleCoordinateRoot = useCallback((root: THREE.Group | null) => {
    setCoordinateRoot(root);
  }, []);
  const contextValue = useMemo(() => ({
    coordinateRoot,
    occluderRadius,
  }), [coordinateRoot, occluderRadius]);

  return (
    <PlanetCullingContext.Provider value={contextValue}>
      <group ref={handleCoordinateRoot} name="planet-culling-root">
        {children}
        <PlanetCullingTick enabled={enabled} />
      </group>
      <PlanetCullingDebugOverlay coordinateRoot={coordinateRoot} />
    </PlanetCullingContext.Provider>
  );
}

function PlanetCullingTick({ enabled }: { readonly enabled: boolean }) {
  const world = useWorld();
  const context = useContext(PlanetCullingContext);
  const debugCamera = useLevaRuntimeStore((state) => state.debugCamera);
  const showCulling = useLevaRuntimeStore((state) => state.showCulling);
  const localCameraPosition = useRef(new THREE.Vector3());
  const lastCameraPosition = useRef(new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0));
  const lastCameraWorldMatrix = useRef(new THREE.Matrix4().makeScale(0, 0, 0));
  const lastProjectionMatrix = useRef(new THREE.Matrix4().makeScale(0, 0, 0));
  const lastUpdate = useRef({ at: 0, camera: null as THREE.Camera | null, root: null as THREE.Object3D | null, enabled });

  useFrame(({ camera }) => {
    const coordinateRoot = context?.coordinateRoot;
    if (!coordinateRoot) return;
    if (!isObjectHierarchyVisible(coordinateRoot)) {
      lastUpdate.current.at = -Infinity;
      return;
    }
    const profiling = isCpuFrameProfilerActive();
    const tickStartedAt = profiling ? performance.now() : 0;

    const basicCamera = useCameraStore.getState().basicCameraRef;
    const referenceCamera = showCulling && debugCamera && basicCamera ? basicCamera : camera;
    referenceCamera.updateWorldMatrix(true, false);
    coordinateRoot.updateWorldMatrix(true, false);
    referenceCamera.getWorldPosition(localCameraPosition.current);
    coordinateRoot.worldToLocal(localCameraPosition.current);
    const now = performance.now();
    const previous = lastUpdate.current;
    if (previous.camera === referenceCamera
      && previous.root === coordinateRoot
      && previous.enabled === enabled
      && now - previous.at < PLANET_VISIBILITY_MAX_STALE_MS
      && lastCameraWorldMatrix.current.equals(referenceCamera.matrixWorld)
      && lastProjectionMatrix.current.equals(referenceCamera.projectionMatrix)
      && lastCameraPosition.current.distanceToSquared(localCameraPosition.current) < PLANET_VISIBILITY_MOVE_DISTANCE_SQ) {
      if (profiling) recordCpuSection('Planet culling tick', performance.now() - tickStartedAt);
      return;
    }

    const startedAt = profiling ? performance.now() : 0;
    updateCullingSystem(world, referenceCamera, coordinateRoot, enabled, localCameraPosition.current, referenceCamera !== camera);
    if (profiling) recordCpuSection('Planet culling', performance.now() - startedAt);
    lastCameraPosition.current.copy(localCameraPosition.current);
    lastCameraWorldMatrix.current.copy(referenceCamera.matrixWorld);
    lastProjectionMatrix.current.copy(referenceCamera.projectionMatrix);
    previous.at = now;
    previous.camera = referenceCamera;
    previous.root = coordinateRoot;
    previous.enabled = enabled;
    if (profiling) recordCpuSection('Planet culling tick', performance.now() - tickStartedAt);
  }, CULLING_FRAME_PRIORITY);

  return null;
}

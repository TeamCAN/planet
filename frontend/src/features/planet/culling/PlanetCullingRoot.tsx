import { useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
import { updateCullingSystem } from '@/core/systems/updateCullingSystem';
import { useCameraStore } from '@/features/camera/stores/useCameraStore';
import { useLevaRuntimeStore } from '@/global/stores/useLevaRuntimeStore';
import { PlanetCullingContext } from './PlanetCullingContext';

export const CULLING_PREPARE_FRAME_PRIORITY = -2;
const CULLING_FRAME_PRIORITY = -1;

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
    </PlanetCullingContext.Provider>
  );
}

function PlanetCullingTick({ enabled }: { readonly enabled: boolean }) {
  const world = useWorld();
  const context = useContext(PlanetCullingContext);
  const debugCamera = useLevaRuntimeStore((state) => state.debugCamera);
  const showCulling = useLevaRuntimeStore((state) => state.showCulling);

  useFrame(({ camera }) => {
    const coordinateRoot = context?.coordinateRoot;
    if (!coordinateRoot) return;

    const basicCamera = useCameraStore.getState().basicCameraRef;
    const referenceCamera = showCulling && debugCamera && basicCamera ? basicCamera : camera;
    updateCullingSystem(world, referenceCamera, coordinateRoot, enabled);
  }, CULLING_FRAME_PRIORITY);

  return null;
}

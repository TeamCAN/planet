import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import type { Collider } from '@dimforge/rapier3d-compat';
import { useSpawnStore } from '@/features/spawn/stores/useSpawnStore';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { COLLISION_GROUPS } from '@/global/constants';
import { ObjectColliderStream } from './objectColliderStream';
import {
  ObjectColliderRegistrationContext,
  ObjectCollidersReadyContext,
  type RegisterObjectColliders,
} from './ObjectColliderStreamingContext';

/** Owns fixed colliders in final world coordinates, independent of lobby visuals. */
export function ObjectColliderStreaming({ children }: { children: ReactNode }) {
  const { world } = useRapier();
  const [ready, setReady] = useState(false);
  const stream = useMemo(() => new ObjectColliderStream<Collider>(
    (collider) => { if (collider.isValid()) world.removeCollider(collider, true); },
  ), [world]);
  const register = useCallback<RegisterObjectColliders>((definitions) => stream.register(
    definitions.map((definition) => ({
      position: definition.position,
      radius: definition.radius,
      create: () => world.createCollider(
        definition.descriptor().setCollisionGroups(COLLISION_GROUPS.OBSTACLE),
      ),
    })),
  ), [stream, world]);

  useFrame(() => {
    const spawn = useSpawnStore.getState();
    const isGameplay = useSceneStore.getState().currentScene === 'PLANET';
    const anchor = isGameplay
      ? usePlayerStatsStore.getState().position
      : spawn.landingPosition;
    if (!anchor || Math.hypot(...anchor) < 1) {
      setReady(false);
      return;
    }
    setReady(stream.update(anchor));
  }, -110);

  return (
    <ObjectColliderRegistrationContext.Provider value={register}>
      <ObjectCollidersReadyContext.Provider value={ready}>{children}</ObjectCollidersReadyContext.Provider>
    </ObjectColliderRegistrationContext.Provider>
  );
}

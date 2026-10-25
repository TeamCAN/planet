import { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import type { WebGPURenderer } from 'three/webgpu';
import { CharacterRef, type Character } from '@/core/traits/CharacterRef';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { useGraphicsRuntime } from '@/features/graphic/settings/GraphicsRuntimeContext';
import { usePlayerDeathStore } from '@/features/player/death/stores/usePlayerDeathStore';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { usePlanetReturnStore } from '@/scenes/stores/usePlanetReturnStore';
import { FRAME_PRIORITY } from '@/global/framePriorities';
import { RearViewPass } from './RearViewPass';
import { getRearViewEyeHeight, updateRearViewCamera } from './rearViewCamera';

export default function RearViewRenderer() {
  const world = useWorld();
  const runtime = useGraphicsRuntime();
  const passRef = useRef<RearViewPass | null>(null);
  useLayoutEffect(() => {
    const pass = new RearViewPass();
    passRef.current = pass;
    return () => { passRef.current = null; pass.dispose(); };
  }, []);

  useFrame(({ gl, scene, camera }) => {
    const pass = passRef.current;
    if (!pass || document.hidden || !useLoadingStore.getState().isTransitionComplete
      || usePlayerDeathStore.getState().status !== 'alive' || usePlanetReturnStore.getState().phase !== 'idle') return;
    const now = performance.now();
    if (pass.needsUpdate(now)) {
      let player: Character | undefined;
      world.query(IsPlayer, CharacterRef).updateEach(([, character]) => { player = character; });
      if (!player) return;
      const eyeHeight = getRearViewEyeHeight(player.world, player.position, player.up, player.isProne ? 0.45 : 1, player.rigidBody);
      updateRearViewCamera(pass.camera, camera, player.position, player.up, eyeHeight);
    }
    runtime.run(() => pass.render(gl as unknown as WebGPURenderer, scene, now), 'rear view');
  }, FRAME_PRIORITY.rearView);
  return null;
}

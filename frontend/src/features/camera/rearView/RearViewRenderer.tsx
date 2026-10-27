import { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import type { WebGPURenderer } from 'three/webgpu';
import { CharacterRef, type Character } from '@/core/traits/CharacterRef';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { useGraphicsRuntime } from '@/features/graphic/settings/GraphicsRuntimeContext';
import { useDamageFeedbackStore } from '@/features/player/damage/useDamageFeedbackStore';
import { getAimBlend } from '@/features/camera/cameraInputBuffer';
import { FRAME_PRIORITY } from '@/global/framePriorities';
import { RearViewPass } from './RearViewPass';
import { getRearViewEyeHeight, updateRearViewCamera } from './rearViewCamera';
import { isRearViewActive, subscribeRearViewInvalidation } from './rearViewLifecycle';
import { useSettingsStore } from '@/features/accounts/settings/stores/useSettingsStore';
import { useRearViewViewport } from './useRearViewViewport';
import { withRearViewCulling } from './withRearViewCulling';
import { beginCpuSection, endCpuSection } from '@/global/utils/cpuFrameProfiler';

export default function RearViewRenderer({ enabled = true }: { enabled?: boolean }) {
  const world = useWorld();
  const runtime = useGraphicsRuntime();
  const preferenceEnabled = useSettingsStore(state => state.settings.hud.rearView.enabled);
  const active = enabled && preferenceEnabled;
  const { insets } = useRearViewViewport();
  const passRef = useRef<RearViewPass | null>(null);
  useLayoutEffect(() => {
    if (!active) return;
    const pass = new RearViewPass();
    passRef.current = pass;
    const unsubscribe = subscribeRearViewInvalidation(() => pass.invalidate());
    return () => { unsubscribe(); passRef.current = null; pass.dispose(); };
  }, [active]);

  useFrame(({ gl, scene, camera }) => {
    const pass = passRef.current;
    if (!pass) return;
    if (!isRearViewActive(document.hidden)) { pass.invalidate(); return; }
    let player: Character | undefined;
    world.query(IsPlayer, CharacterRef).updateEach(([, character]) => { player = character; });
    if (!player) { pass.invalidate(); return; }
    const now = performance.now();
    if (pass.needsUpdate(now)) {
      const eyeHeight = getRearViewEyeHeight(player.world, player.position, player.up, player.isProne ? 0.45 : 1, player.rigidBody);
      updateRearViewCamera(pass.camera, camera, player.position, player.up, eyeHeight);
    }
    const render = () => pass.render(gl as unknown as WebGPURenderer, scene, now, {
      aimBlend: getAimBlend(), rearHitUntil: useDamageFeedbackStore.getState().rearHitUntil,
      settings: useSettingsStore.getState().settings.hud.rearView, insets,
    });
    const scope = beginCpuSection('Rear view total');
    try {
      runtime.run(() => {
        if (pass.needsUpdate(now)) withRearViewCulling(world, pass.camera, render);
        else render();
      }, 'rear view');
    } finally { endCpuSection(scope); }
  }, FRAME_PRIORITY.rearView);
  return null;
}

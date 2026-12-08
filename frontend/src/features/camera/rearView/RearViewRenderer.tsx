import { useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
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
import { beginCpuSection, endCpuSection, recordCpuCounter } from '@/global/utils/cpuFrameProfiler';
import { hasShadowFrameWork } from '@/features/shadow/shadowFrameWork';
import { rearViewStaggeringEnabled } from './rearViewUpdateSchedule';
import { registerGameplayPreparation } from '@/features/graphic/gpuPreparation/gameplayPreparation';

export default function RearViewRenderer({ enabled = true }: { enabled?: boolean }) {
  const world = useWorld();
  const { gl, scene } = useThree();
  const runtime = useGraphicsRuntime();
  const preferenceEnabled = useSettingsStore(state => state.settings.hud.rearView.enabled);
  const active = enabled && preferenceEnabled;
  const { insets } = useRearViewViewport();
  const passRef = useRef<RearViewPass | null>(null);
  useLayoutEffect(() => {
    // Keep the same pass/camera through the landing transition, including its warmed shaders.
    if (!preferenceEnabled) return;
    const pass = new RearViewPass();
    passRef.current = pass;
    const unsubscribe = subscribeRearViewInvalidation(() => pass.invalidate());
    let prepared = false;
    const unregister = registerGameplayPreparation(scene, async (camera, withView) => {
      if (prepared) return;
      let player: Character | undefined;
      world.query(IsPlayer, CharacterRef).updateEach(([, character]) => { player = character; });
      if (!player) throw new Error('Rear view preparation requires the landing player');
      const landingPlayer = player;
      const renderer = gl as unknown as WebGPURenderer;
      let compilation: Promise<void> | undefined;
      withView(() => {
        const eyeHeight = getRearViewEyeHeight(landingPlayer.world, landingPlayer.position, landingPlayer.up, 1, landingPlayer.rigidBody);
        updateRearViewCamera(pass.camera, camera, landingPlayer.position, landingPlayer.up, eyeHeight);
        pass.invalidate();
        withRearViewCulling(world, pass.camera, () => {
          compilation = pass.render(renderer, scene, performance.now(), {
            aimBlend: 0, rearHitUntil: 0, settings: useSettingsStore.getState().settings.hud.rearView,
          }, true);
        });
      });
      await compilation;
      if (passRef.current !== pass) return;
      await renderer.readRenderTargetPixelsAsync(pass.target, 0, 0, 1, 1);
      prepared = true;
      pass.invalidate();
    });
    return () => { unregister(); unsubscribe(); passRef.current = null; pass.dispose(); };
  }, [preferenceEnabled, gl, scene, world]);

  useFrame(({ gl, scene, camera, clock }) => {
    const pass = passRef.current;
    if (!active || !pass) return;
    if (!isRearViewActive(document.hidden)) { pass.invalidate(); return; }
    let player: Character | undefined;
    world.query(IsPlayer, CharacterRef).updateEach(([, character]) => { player = character; });
    if (!player) { pass.invalidate(); return; }
    const now = performance.now();
    const due = pass.needsUpdate(now);
    const update = pass.shouldUpdate(now, rearViewStaggeringEnabled() && hasShadowFrameWork(gl, clock.elapsedTime));
    const deferred = due && !update;
    if (deferred) recordCpuCounter('Rear scene update deferred', 1);
    if (update) {
      const eyeHeight = getRearViewEyeHeight(player.world, player.position, player.up, player.isProne ? 0.45 : 1, player.rigidBody);
      updateRearViewCamera(pass.camera, camera, player.position, player.up, eyeHeight);
    }
    const render = () => pass.render(gl as unknown as WebGPURenderer, scene, now, {
      aimBlend: getAimBlend(), rearHitUntil: useDamageFeedbackStore.getState().rearHitUntil,
      settings: useSettingsStore.getState().settings.hud.rearView, insets,
    }, false, deferred);
    const scope = beginCpuSection('Rear view total');
    try {
      runtime.run(() => {
        if (update) withRearViewCulling(world, pass.camera, render);
        else render();
      }, 'rear view');
    } finally { endCpuSection(scope); }
  }, FRAME_PRIORITY.rearView);
  return null;
}

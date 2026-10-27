import { CharacterRef } from '@/core/traits/CharacterRef';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { markPoseStage } from '@/global/utils/poseTelemetry';
import { useWorld } from "koota/react";
import { updatePlayerMovement } from "@/core/systems/updatePlayerMovement";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { useSkipUnfocusedFrame } from "../hooks/useSkipUnfocusedFrame";
import { usePlayerDeathStore } from "@/features/player/death";
import { MAX_FRAME_DELTA } from "@/global/constants";
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { isCpuFrameProfilerActive, recordCpuCounter, recordCpuSection } from '@/global/utils/cpuFrameProfiler';

// Lifecycle component driving player movement and snowball physics updates each frame
export default function WorldTick({ active = true }: { active?: boolean }) {
  const world = useWorld();
  const { world: rapierWorld } = useRapier();
  const skipNextFrameRef = useSkipUnfocusedFrame();

  useFrame((_, rawDelta) => {
    if (!active) return;
    // Skip the first frame after regaining tab focus to avoid a large delta spike
    if (skipNextFrameRef.current) {
      skipNextFrameRef.current = false;
      return;
    }
    if (usePlayerDeathStore.getState().status === 'dead') return;

    // Clamp hitch frames so a stutter doesn't dump seconds of elapsed time into
    // one update (e.g. instantly growing the snowball score)
    const delta = Math.min(rawDelta, MAX_FRAME_DELTA);

    const profiling = isCpuFrameProfilerActive();
    const startedAt = profiling ? performance.now() : 0;
    updatePlayerMovement(world, rapierWorld, delta);
    if (profiling) {
      world.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
        const p = character.position, q = character.rigidBody.rotation();
        markPoseStage('body', 'move', [p.x, p.y, p.z, q.x, q.y, q.z, q.w]);
      });
      recordCpuSection('Player movement', performance.now() - startedAt);
      if (usePlayerStatsStore.getState().isDashing) recordCpuCounter('Dashing frames', 1);
    }
  }, -100);


  return null;
}

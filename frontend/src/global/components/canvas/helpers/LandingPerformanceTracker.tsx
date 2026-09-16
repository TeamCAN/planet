import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAfterPhysicsStep, useBeforePhysicsStep } from '@react-three/rapier';
import { useSceneStore } from '@/scenes/stores/useSceneStore';

/** Development-only measurements; physics CPU time is distinct from frame time. */
export default function LandingPerformanceTracker() {
  const state = useRef({
    startedAt: 0, reported: false, stepStart: 0, physicsMs: 0,
    frames: [] as number[], physics: [] as number[],
  });
  useBeforePhysicsStep(() => { state.current.stepStart = performance.now(); });
  useAfterPhysicsStep(() => { state.current.physicsMs += performance.now() - state.current.stepStart; });
  useFrame((_, delta) => {
    const sample = state.current;
    if (useSceneStore.getState().currentScene !== 'PLANET') {
      sample.startedAt = 0;
      sample.reported = false;
      sample.frames.length = 0;
      sample.physics.length = 0;
      sample.physicsMs = 0;
      return;
    }
    const physicsMs = sample.physicsMs;
    sample.physicsMs = 0;
    if (sample.reported) return;
    if (document.hidden) {
      sample.startedAt = 0;
      sample.frames.length = 0;
      sample.physics.length = 0;
      return;
    }
    if (!sample.startedAt) {
      sample.startedAt = performance.now();
    }
    sample.frames.push(delta * 1000);
    sample.physics.push(physicsMs);
    if (performance.now() - sample.startedAt < 8000) return;
    sample.reported = true;
    const sorted = [...sample.frames].sort((a, b) => a - b);
    const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    console.info('[Landing performance: first 8 seconds]', {
      averageFps: Math.round(1000 / average(sample.frames)),
      frameP95Ms: Number(sorted[Math.floor((sorted.length - 1) * 0.95)].toFixed(2)),
      worstFrameMs: Number(sorted.at(-1)!.toFixed(2)),
      framesOver50Ms: sample.frames.filter((ms) => ms > 50).length,
      averagePhysicsCpuMs: Number(average(sample.physics).toFixed(2)),
      worstPhysicsCpuMs: Number(Math.max(...sample.physics).toFixed(2)),
    });
  }, -120);
  return null;
}

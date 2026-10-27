/* eslint-disable react-refresh/only-export-components -- Browser fixture exports a runner beside its R3F probe. */
import { useEffect } from 'react';
import { createRoot } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import { WebGPURenderer } from 'three/webgpu';
import { useLocalPlayerSpawn } from '../features/spawn/hooks/useLocalPlayerSpawn';
import { useLoadingStore } from '../features/ui/stores/useLoadingStore';
import { useSpawnStore } from '../features/spawn/stores/useSpawnStore';
import { useNetworkStore } from '../features/network/stores/useNetworkStore';

const brokenPlanner = { spawn: () => { throw new Error('injected planner failure'); } };
function SpawnProbe({ plannerThrows, mounted }: { plannerThrows: boolean; mounted: () => void }) {
  useLocalPlayerSpawn(true, plannerThrows ? brokenPlanner : undefined);
  useEffect(mounted, [mounted]);
  return null;
}

export async function testSpawnHookFailuresBrowser() {
  const results: { scenario: string; elapsedMs: number }[] = [];
  for (const plannerThrows of [true, false]) {
    useNetworkStore.setState({ roomId: '', spawnRequestId: 0 });
    useSpawnStore.getState().clearLandingPlan();
    useLoadingStore.getState().beginLoadingSession();
    const canvas = document.createElement('canvas'); document.body.append(canvas);
    const renderer = new WebGPURenderer({ canvas, forceWebGL: true }); await renderer.init();
    const root = createRoot(canvas);
    await root.configure({ gl: renderer, frameloop: 'never', size: { width: 16, height: 16, top: 0, left: 0 } });
    const started = performance.now();
    const originalError = console.error;
    if (plannerThrows) console.error = (...args: unknown[]) => {
      if (String(args[0]).includes('[useLocalPlayerSpawn] Spawn planning failed:')) return;
      originalError(...args);
    };
    try {
      await new Promise<void>(resolve => root.render(<Physics gravity={[0, 0, 0]}><SpawnProbe plannerThrows={plannerThrows} mounted={resolve} /></Physics>));
      while (useLoadingStore.getState().playerSpawnStatus !== 'failed') {
        if (performance.now() - started > 30000) throw new Error('Spawn hook failed to terminate');
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      const elapsedMs = performance.now() - started;
      const message = useLoadingStore.getState().playerSpawnError;
      if (!message) throw new Error('Spawn hook must publish a failure reason');
      if (!plannerThrows && elapsedMs < 24000) throw new Error('Position resolution timed out before its deadline');
      results.push({ scenario: plannerThrows ? 'actual hook catches planner exception' : 'actual hook exits empty-world resolution after 24 seconds', elapsedMs });
    } finally {
      console.error = originalError;
      root.unmount();
      await new Promise(resolve => setTimeout(resolve, 600));
      renderer.dispose(); canvas.remove();
    }
  }
  return { passed: results };
}

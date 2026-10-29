import { Suspense, useLayoutEffect } from 'react';
import { createRoot, extend, useFrame, useThree, type RootState } from '@react-three/fiber';
import { createWorld } from 'koota';
import { WorldProvider } from 'koota/react';
import * as THREE from 'three/webgpu';
import { EmberTerrainPreviewRenderer } from '../features/planet/ember/EmberPlanetWorldRenderer';
import EmberVegetation from '../features/planet/ember/EmberVegetation';
import EmberGrass from '../features/planet/ember/EmberGrass';
import { PlanetCullingRoot } from '../features/planet/culling/PlanetCullingRoot';
import { CSMProvider } from '../features/shadow/CSMProvider';
import { GraphicsRuntimeContext, type GraphicsRuntime } from '../features/graphic/settings/GraphicsRuntimeContext';
import { resolveGraphicsSettings } from '../features/graphic/settings/resolveGraphicsSettings';
import { GRAPHICS_SNAPSHOTS } from '../features/graphic/settings/snapshots';
import { installRendererCpuProfiler } from '../global/utils/rendererCpuProfiler';
import { beginCpuFrame, finishCpuFrame, setCpuFrameProfilerActive, takeCpuSectionStats } from '../global/utils/cpuFrameProfiler';
import { updatePlanetLightBounceSystem } from '../core/systems/updatePlanetLightBounceSystem';
import { useSceneStore } from '../scenes/stores/useSceneStore';
import { planetSettings } from '../features/planet/constants';
import { createRoot as createDomRoot } from 'react-dom/client';
import PlanetBackground from '../scenes/PlanetBackground';
import { useAuthStore } from '../features/accounts/auth/stores/useAuthStore';
import { usePlanetUiModeStore } from '../features/ui/stores/usePlanetUiModeStore';
import { useLevaRuntimeStore } from '../global/stores/useLevaRuntimeStore';
import { useLoadingStore } from '../features/ui/stores/useLoadingStore';
import { readCpuProfileCapture } from '../global/utils/cpuFrameProfiler';
import { useSpawnStore } from '../features/spawn/stores/useSpawnStore';
import { usePlayerDeathStore } from '../features/player/death/stores/usePlayerDeathStore';
import { sampleEmberElevation } from '../features/planet/ember/emberTerrain';

extend({ Group: THREE.Group, Mesh: THREE.Mesh, InstancedMesh: THREE.InstancedMesh, AmbientLight: THREE.AmbientLight });
export async function measureSharedEmberBrowser() {
  const container = document.createElement('div'); container.id = 'root'; document.body.replaceChildren(container);
  const world = createWorld(), root = createDomRoot(container);
  useAuthStore.setState({ isLoading: false, isGuest: true, useAdmin: false });
  usePlanetUiModeStore.setState({ mode: 'development' });
  useLevaRuntimeStore.setState({ sceneMonitor: true });
  useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
  useSpawnStore.getState().setLandingPlan({ direction: [0, 1, 0], position: [0, planetSettings.radius + sampleEmberElevation(0, 1, 0) + 2, 0] });
  root.render(<WorldProvider world={world}><Suspense><PlanetBackground /></Suspense></WorldProvider>);
  const start = performance.now();
  while (performance.now() - start < 60000) {
    await new Promise(resolve => setTimeout(resolve, 500));
    const loading = useLoadingStore.getState();
    if (loading.sceneProgress === 100 && loading.shaderStatus === 'complete') break;
  }
  useLoadingStore.setState({ isTransitionComplete: true, isPlayerPhysicsFrozen: false, playerSpawnStatus: 'ready' });
  usePlayerDeathStore.setState({ status: 'alive', respawnPending: false });
  await new Promise(resolve => setTimeout(resolve, 5000));
  const capture = readCpuProfileCapture();
  const recent = capture.frames.slice(-60);
  const totals: Record<string, number> = {};
  for (const frame of recent) for (const [name, section] of Object.entries(frame.sections)) totals[name] = (totals[name] ?? 0) + section.inclusiveMs / recent.length;
  const result = { frames: recent.length, cpuAvg: recent.reduce((sum, frame) => sum + frame.cpuMs, 0) / recent.length, sections: totals,
    loading: { progress: useLoadingStore.getState().sceneProgress, shaders: useLoadingStore.getState().shaderStatus, playerSpawn: useLoadingStore.getState().playerSpawnStatus, frozen: useLoadingStore.getState().isPlayerPhysicsFrozen }, gauges: capture.gauges };
  return result;
}
export async function measureEmberRenderBrowser(forceWebGL = false) {
  const world = createWorld();
  const canvas = document.createElement('canvas'); document.body.replaceChildren(canvas);
  const renderer = new THREE.WebGPURenderer({ canvas, forceWebGL, antialias: false });
  await renderer.init(); renderer.setSize(960, 640); renderer.shadowMap.enabled = true;
  const camera = new THREE.PerspectiveCamera(75, 1.5, .1, 4000);
  camera.position.set(0, 514, 15); camera.lookAt(0, 506, -30); camera.updateMatrixWorld();
  const root = createRoot(canvas);
  await root.configure({ gl: renderer, camera, shadows: true, frameloop: 'never', size: { width: 960, height: 640, top: 0, left: 0 } });
  const backend = forceWebGL ? 'webgl2' : 'webgpu';
  const effective = resolveGraphicsSettings(GRAPHICS_SNAPSHOTS.high.values, {
    backend, deviceDpr: 1, width: 960, height: 640, maxTextureSize: 8192, scope: 'game', postprocessingDisabled: false,
  });
  const runtime: GraphicsRuntime = { effective, run: op => { op(); return true; }, rendered: () => {} };
  let ready!: (value: RootState) => void;
  const started = new Promise<RootState>(resolve => { ready = resolve; });
  function Driver() {
    const state = useThree();
    useLayoutEffect(() => { ready(state); }, [state]);
    useFrame(() => updatePlanetLightBounceSystem(world), -3);
    useFrame(({ scene }) => renderer.render(scene, camera), 1);
    return <><ambientLight intensity={1.5} /><CSMProvider />
      <PlanetCullingRoot occluderRadius={planetSettings.radius + planetSettings.seaLevel}>
        <EmberTerrainPreviewRenderer /><EmberVegetation colliders={false} /><EmberGrass />
      </PlanetCullingRoot></>;
  }
  useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
  root.render(<WorldProvider world={world}><GraphicsRuntimeContext.Provider value={runtime}><Suspense><Driver /></Suspense></GraphicsRuntimeContext.Provider></WorldProvider>);
  const state = await started;
  const uninstall = installRendererCpuProfiler(renderer, state.scene, () => camera);
  const timings: Record<string, unknown> = {};
  try {
    for (let i = 0; i < 15; i++) {
      await new Promise(requestAnimationFrame); state.advance(performance.now() / 1000);
    }
    setCpuFrameProfilerActive(true);
    for (let i = 0; i < 60; i++) {
      await new Promise(requestAnimationFrame);
      beginCpuFrame(); state.advance(performance.now() / 1000); finishCpuFrame();
    }
    for (const [name, stats] of takeCpuSectionStats()) timings[name] = { avgMs: stats.total / 60, maxMs: stats.callMax };
    let objects = 0, meshes = 0;
    state.scene.traverse(o => { objects++; if ((o as THREE.Mesh).isMesh) meshes++; });
    return { backend, objects, meshes, draws: renderer.info.render.drawCalls, timings };
  } finally {
    setCpuFrameProfilerActive(false); uninstall(); root.unmount();
    await new Promise(resolve => setTimeout(resolve, 650));
    world.destroy();
  }
}

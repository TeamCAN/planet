import { Suspense, useLayoutEffect } from 'react';
import { createRoot, extend, useFrame, useThree, type RootState } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import { createWorld } from 'koota';
import { WorldProvider } from 'koota/react';
import * as THREE from 'three/webgpu';
import EmberPlanetWorldRenderer from '../features/planet/ember/EmberPlanetWorldRenderer';
import { sampleEmberElevation } from '../features/planet/ember/emberTerrain';
import { CSMProvider } from '../features/shadow/CSMProvider';
import { GraphicsRuntimeContext, type GraphicsRuntime } from '../features/graphic/settings/GraphicsRuntimeContext';
import { resolveGraphicsSettings } from '../features/graphic/settings/resolveGraphicsSettings';
import { GRAPHICS_SNAPSHOTS } from '../features/graphic/settings/snapshots';
import { useSceneStore } from '../scenes/stores/useSceneStore';
import { useLoadingStore } from '../features/ui/stores/useLoadingStore';
import { Cullable } from '../core/traits/Cullable';
import { updatePlanetLightBounceSystem } from '../core/systems/updatePlanetLightBounceSystem';
import { installRendererCpuProfiler } from '../global/utils/rendererCpuProfiler';
import * as profiler from '../global/utils/cpuFrameProfiler';
import { EnemyRenderer } from '../features/enemy/EnemyRenderer';
import { latestEnemySnapshots, latestEnemyHits } from '../features/network/networkEventQueue';
import { ProjectedLabels } from '../global/components/ProjectedLabels';
import type { EnemyServerState } from '../features/network/types';
import { updateRemoteAvatarCulling } from '../features/player/remoteAvatarCulling';
import { WATER_RENDER_LAYER, WATER_DEPTH_EXCLUDED_LAYER, VEGETATION_RENDER_LAYER } from '../features/planet/renderLayers';

extend(THREE as unknown as Parameters<typeof extend>[0]);
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const frame = () => new Promise<number>(resolve => requestAnimationFrame(resolve));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * .95)] ?? 0;
function category(object: THREE.Object3D) {
  const path: string[] = [];
  for (let node: THREE.Object3D | null = object; node; node = node.parent) if (node.name) path.push(node.name);
  if (path.includes('procedural-grass')) return 'grass';
  if (path.includes('procedural-planet-objects')) return 'vegetation';
  if (path.includes('audit-enemies')) return 'enemies';
  const mesh = object as THREE.Mesh;
  if (mesh.geometry?.hasAttribute('emberForestSignal')) return 'terrain';
  const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material & { emissiveIntensity?: number };
  if (path.includes('preview-water-meshes') || (material && 'uniforms' in material && (material as unknown as { uniforms: { uDepthEnabled?: unknown } }).uniforms?.uDepthEnabled)) return 'water';
  if (material?.emissiveIntensity === .16) return 'structures';
  const parameters = (mesh.geometry as THREE.BoxGeometry)?.parameters;
  if (parameters?.width === 1.4 && parameters.height === 2.4 && parameters.depth === .5) return 'dummies';
  return 'other';
}

export async function harness(map: boolean) {
  const canvas = document.createElement('canvas'); document.body.append(canvas);
  const world = createWorld();
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false }); await renderer.init();
  renderer.setSize(960, 640); renderer.shadowMap.enabled = map;
  const camera = new THREE.PerspectiveCamera(75, 1.5, .1, 2000);
  for (const layer of [WATER_RENDER_LAYER, WATER_DEPTH_EXCLUDED_LAYER, VEGETATION_RENDER_LAYER]) camera.layers.enable(layer);
  const effective = resolveGraphicsSettings(GRAPHICS_SNAPSHOTS.high.values, {
    backend: 'webgpu', deviceDpr: 1, width: 960, height: 640, maxTextureSize: 8192, scope: 'game', postprocessingDisabled: false,
  });
  const runtime: GraphicsRuntime = { effective, run: op => { op(); return true; }, rendered: () => {} };
  const root = createRoot(canvas); await root.configure({ gl: renderer, camera, shadows: map, frameloop: 'never', size: { width: 960, height: 640, top: 0, left: 0 } });
  let state: RootState | undefined;
  const errors: string[] = [];
  const onError = (event: ErrorEvent) => errors.push(event.message);
  window.addEventListener('error', onError);
  function Driver({ children }: { children?: React.ReactNode }) {
    const value = useThree(); useLayoutEffect(() => { state = value; }, [value]);
    useFrame(() => updatePlanetLightBounceSystem(world), -3);
    useFrame(() => updateRemoteAvatarCulling(camera), .9);
    useFrame(({ scene }) => renderer.render(scene, camera), 2);
    return <><ambientLight intensity={1.5} />{map && <CSMProvider />}<ProjectedLabels>{children}</ProjectedLabels></>;
  }
  const render = (children: React.ReactNode) => root.render(<WorldProvider world={world}><GraphicsRuntimeContext.Provider value={runtime}>
    <Suspense><Physics gravity={[0, 0, 0]}><Driver>{children}</Driver></Physics></Suspense>
  </GraphicsRuntimeContext.Provider></WorldProvider>);
  useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
  render(map ? <EmberPlanetWorldRenderer /> : null);
  const deadline = performance.now() + 90000;
  while (!state && performance.now() < deadline) { if (errors.length) throw new Error(errors.join('\n')); await wait(100); }
  if (!state) throw new Error('TPS audit fixture did not mount');
  const current = state;
  while (map && useLoadingStore.getState().sceneProgress < 100 && performance.now() < deadline) { current.advance(await frame() / 1000); }
  if (map && useLoadingStore.getState().sceneProgress < 100) throw new Error('Terrain fixture not fully ready');
  current.scene.fog = new THREE.Fog('#c0b398', 70, 380);
  let mode = 'baseline';
  let ledger: Record<string, number> = {};
  const cachedCategories = new WeakMap<THREE.Object3D, string>();
  const uninstall = installRendererCpuProfiler(renderer, current.scene, () => camera);
  const originalObject = renderer.renderObject, originalRender = renderer.render;
  renderer.renderObject = function (...args) {
    const object = args[0], view = args[2];
    let kind = cachedCategories.get(object); if (!kind) { kind = category(object); cachedCategories.set(object, kind); }
    const pass = view.name.startsWith('planet-csm-shadow-') ? 'shadow' : 'main';
    if (mode === `no-${kind}` || (mode === 'no-shadows' && pass === 'shadow')) return;
    const key = `${pass}:${kind}`; ledger[key] = (ledger[key] ?? 0) + 1;
    return originalObject.apply(this, args);
  };
  renderer.render = function (scene, view) {
    if (mode === 'no-water' && scene.name === 'water-depth-scene') return;
    return originalRender.call(this, scene, view);
  };
  async function measure(name: string, ms = 3000) {
    mode = name;
    for (let n = 0; n < 30; n++) current.advance(await frame() / 1000);
    profiler.setCpuFrameProfilerActive(true);
    ledger = {};
    const cpu: number[] = [], deltas: number[] = [];
    const started = performance.now(); let previous = started;
    while (performance.now() - started < ms) {
      const now = await frame(); deltas.push(now - previous); previous = now;
      profiler.beginCpuFrame(); const at = performance.now(); current.advance(now / 1000); cpu.push(performance.now() - at); profiler.finishCpuFrame();
    }
    const sections = Object.fromEntries([...profiler.takeCpuSectionStats()].map(([key, value]) => [key, { meanMs: value.total / cpu.length, p95: value.p95 }]));
    profiler.setCpuFrameProfilerActive(false);
    return { name, frames: cpu.length, cpuMeanMs: mean(cpu), cpuP95Ms: p95(cpu), frameMeanMs: mean(deltas), frameP95Ms: p95(deltas),
      drawsPerFrame: Object.fromEntries(Object.entries(ledger).map(([key, count]) => [key, count / cpu.length])), sections };
  }
  function inventory() {
    const registered = new Set<THREE.Object3D>(); const targets: Record<string, { targets: number; visibleInstances: number; totalInstances: number }> = {};
    world.query(Cullable).updateEach(([target]) => {
      const objects = target.kind === 'object' ? [target.object] : target.objects;
      if (!objects.length) return;
      objects.forEach(object => registered.add(object));
      const kind = category(objects[0]); const row = targets[kind] ??= { targets: 0, visibleInstances: 0, totalInstances: 0 }; row.targets++;
      if (target.kind === 'instanced') { row.visibleInstances += target.visibleIndices.length; row.totalInstances += target.instances.length; }
    });
    const rows: Record<string, { meshes: number; customCulled: number; frustumDisabled: number; casters: number }> = {};
    current.scene.traverse(object => {
      const mesh = object as THREE.Mesh; if (!mesh.isMesh) return;
      const row = rows[category(object)] ??= { meshes: 0, customCulled: 0, frustumDisabled: 0, casters: 0 };
      row.meshes++; if (registered.has(mesh)) row.customCulled++; if (!mesh.frustumCulled) row.frustumDisabled++; if (mesh.castShadow) row.casters++;
    });
    return { rows, targets };
  }
  async function close() {
    renderer.renderObject = originalObject; renderer.render = originalRender; uninstall(); profiler.setCpuFrameProfilerActive(false);
    root.unmount(); await wait(650); world.destroy(); renderer.dispose(); canvas.remove();
    window.removeEventListener('error', onError);
  }
  return { camera, current, world, render, measure, inventory, close };
}

export async function auditTps() {
  const map = await harness(true); const mapResults = [];
  try {
    const views = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(504, 94, 34).normalize()];
    for (const [index, up] of views.entries()) {
      const terrain = up.clone().multiplyScalar(500 + sampleEmberElevation(up.x, up.y, up.z));
      const forward = new THREE.Vector3(0, 0, -1).projectOnPlane(up).normalize();
      map.camera.position.copy(terrain).addScaledVector(up, 5).addScaledVector(forward, -8); map.camera.up.copy(up);
      map.camera.lookAt(terrain.clone().addScaledVector(forward, 28)); map.camera.updateMatrixWorld();
      const samples = [];
      for (const mode of ['baseline', 'no-grass', 'no-vegetation', 'no-water', 'no-structures', 'no-dummies', 'no-shadows', 'baseline-repeat']) {
        const sample = await map.measure(mode); samples.push(sample); console.info('map audit', index, mode, sample.cpuMeanMs);
      }
      mapResults.push({ view: index === 0 ? 'north-arena' : 'session-anchor-direction', inventory: map.inventory(), samples });
    }
  } finally { await map.close(); }
  const enemies = await harness(false); const enemyResults = [];
  try {
    enemies.camera.position.set(0, 0, 0); enemies.camera.lookAt(0, 0, -1); enemies.camera.updateMatrixWorld();
    for (const scenario of [{name:'none',count:0,z:-15}, {name:'near-8',count:8,z:-15}, {name:'near-24',count:24,z:-15},
      {name:'far-24',count:24,z:-220}, {name:'behind-24',count:24,z:220}, {name:'hidden-24',count:24,z:-220}, {name:'none-repeat',count:0,z:-15}]) {
      latestEnemySnapshots.clear(); latestEnemyHits.clear();
      const configs: {id:string; position:[number,number,number]}[] = Array.from({length:scenario.count},(_,index)=>({id:`audit-${scenario.name}-${index}`,position:[(index%6-2.5)*2.5,0,scenario.z-Math.floor(index/6)*2.5]}));
      for (const config of configs) latestEnemySnapshots.set(config.id, { id:config.id,position:{x:config.position[0],y:0,z:config.position[2]},rotation:{x:0,y:0,z:0,w:1},hp:100,maxHp:100,isElite:false,moveSpeed:3 } satisfies EnemyServerState);
      enemies.render(<group name="audit-enemies" visible={scenario.name!=='hidden-24'}>{configs.map(config=><EnemyRenderer key={config.id} {...config}/>)}</group>);
      await wait(300);
      const sample = await enemies.measure('baseline');
      if (scenario.count && scenario.z < 0 && scenario.name !== 'hidden-24' && !(sample.drawsPerFrame['main:enemies'] > 0)) throw new Error('Visible enemy fixtures must actually draw');
      enemyResults.push({scenario:scenario.name,count:scenario.count,...sample}); console.info('enemy audit', scenario.name, sample.cpuMeanMs);
    }
  } finally { await enemies.close(); latestEnemySnapshots.clear(); latestEnemyHits.clear(); }
  return { capturedAt:new Date().toISOString(), backend:'webgpu',size:[960,640],map:mapResults,enemies:enemyResults,
    limitations:['Isolated high-settings WebGPU fixtures, not user FPS or full gameplay. No network/accounts/session changes.',
      'Map fixture includes actual terrain, water, vegetation, grass, structures/dummies and CSM; excludes clouds, postprocessing, rear view and gameplay.',
      'Ablations suppress draw submission; traversal, simulation and some setup remain. Their savings are lower bounds and not additive.',
      'Enemy fixture uses static snapshots and active production interpolation/colliders/models; excludes spawn/death churn and hit effects.'] };
}

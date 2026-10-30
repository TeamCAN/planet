import { createRoot, extend } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { GrenadeExplosionFxRenderer } from '../features/effects/explosion/GrenadeExplosionFxRenderer';
import { GRENADE_EXPLOSION_FX_LIMIT, useGrenadeFxStore } from '../features/effects/explosion/useGrenadeFxStore';
import { getRendererBackendName } from '../features/graphic/renderer/rendererCapabilities';

export async function testExplosionRendering(forceWebGL: boolean) {
  extend({ InstancedMesh: THREE.InstancedMesh, MeshBasicMaterial: THREE.MeshBasicMaterial,
    IcosahedronGeometry: THREE.IcosahedronGeometry, OctahedronGeometry: THREE.OctahedronGeometry,
    PlaneGeometry: THREE.PlaneGeometry, PointLight: THREE.PointLight });
  const assert = (value: unknown, message: string) => { if (!value) throw new Error(message); };
  const canvas = document.createElement('canvas'); document.body.append(canvas);
  const renderer = new THREE.WebGPURenderer({ canvas, forceWebGL }); await renderer.init();
  const backend = getRendererBackendName(renderer);
  assert(forceWebGL || backend === 'webgpu', 'actual WebGPU is required');
  renderer.setClearColor('#6d8278');
  const root = createRoot(canvas);
  let advance!: (time: number) => void, scene!: THREE.Scene;
  await root.configure({ gl: renderer, frameloop: 'never', size: { width: 720, height: 540, top: 0, left: 0 },
    camera: { position: [0, 4, 17], fov: 45 }, onCreated: state => { advance = state.advance; scene = state.scene; } });
  const store = useGrenadeFxStore.getState();
  let tick = 0;
  const step = () => advance(tick += 1 / 60);
  const phase = (age: number) => {
    useGrenadeFxStore.setState(state => ({ explosions: state.explosions.map(fx => ({ ...fx, receivedAt: performance.now() - age })) }));
    step();
  };
  const scale = () => {
    const mesh = scene.getObjectByName('explosion-smoke') as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4(); mesh.getMatrixAt(0, matrix);
    return new THREE.Vector3().setFromMatrixScale(matrix).x;
  };
  try {
    store.clear(); root.render(<GrenadeExplosionFxRenderer />);
    for (let i = 0; i < 100 && !scene?.getObjectByName('explosion-smoke'); i++) await new Promise(resolve => setTimeout(resolve, 20));
    step(); await renderer.compileAsync(scene, new THREE.PerspectiveCamera());
    const nodeCount = scene.children.length;
    const origin = { x: 0, y: 0, z: 0 };
    store.addExplosion(origin);
    origin.x = 100;
    assert(useGrenadeFxStore.getState().explosions[0].position.x === 0, 'event must snapshot its position');
    phase(180);
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    phase(180); const early = scale();
    const screenshot = canvas.toDataURL('image/png');
    const capture = document.createElement('canvas'); capture.width = canvas.width; capture.height = canvas.height;
    const context = capture.getContext('2d')!; context.drawImage(canvas, 0, 0);
    const pixels = context.getImageData(0, 0, capture.width, capture.height).data;
    let hotPixels = 0, darkPixels = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 220 && pixels[i + 1] > 140 && pixels[i + 2] < 210) hotPixels++;
      if (pixels[i] < 60 && pixels[i + 1] < 60 && pixels[i + 2] < 80) darkPixels++;
    }
    assert(hotPixels > 100 && darkPixels > 500, 'render must contain luminous fire and dark low-poly smoke');
    phase(600); const middle = scale();
    phase(1100); const late = scale();
    assert(early > middle && middle > late && late > 0, 'particles must shrink with time');
    phase(1300);
    assert(useGrenadeFxStore.getState().explosions.length === 0, 'expired effects must be removed');
    for (const node of scene.children) if (node instanceof THREE.InstancedMesh) assert(node.count === 0, 'expired instance pools must be empty');
    for (let i = 0; i < 20; i++) store.addExplosion({ x: i % 2, y: 0, z: 0 }, 1.3);
    assert(useGrenadeFxStore.getState().explosions.length === GRENADE_EXPLOSION_FX_LIMIT, 'simultaneous effects must be bounded');
    phase(200);
    assert(scene.children.length === nodeCount, 'detonations must reuse scene nodes');
    store.clear(); step();
    assert(scene.children.filter(node => node instanceof THREE.PointLight).every(light => light.intensity === 0), 'idle light must turn off');
    return { backend, screenshot, hotPixels, darkPixels, scales: [early, middle, late], passed: ['production renderer', 'visible glow and charcoal facets', 'progressive shrink', 'expiration', 'bounded pools', 'position snapshot', 'stable scene nodes', 'idle light'] };
  } finally {
    store.clear(); root.unmount();
    await new Promise(resolve => setTimeout(resolve, 600)); renderer.dispose(); canvas.remove();
  }
}

export async function testFireFieldRendering(forceWebGL: boolean) {
  const { SkillEffects } = await import('../features/progression/SkillEffects');
  const { queueSkillEffect, clearSkillEffects } = await import('../features/progression/skillEffectQueue');
  const { useFireFieldFxStore } = await import('../features/effects/fireField/useFireFieldFxStore');
  const { createFireFieldLayout } = await import('../features/effects/fireField/fireFieldParticles');
  const { getSharedTerrainSurfaceIndex } = await import('../features/planet/terrainSurfaceIndex');
  const { localEffects } = await import('../features/progression/skillReactions');
  extend({ Mesh: THREE.Mesh, CircleGeometry: THREE.CircleGeometry, CylinderGeometry: THREE.CylinderGeometry,
    SphereGeometry: THREE.SphereGeometry });
  const assert = (value: unknown, message: string) => { if (!value) throw new Error(message); };
  const canvas = document.createElement('canvas'); document.body.append(canvas);
  const renderer = new THREE.WebGPURenderer({ canvas, forceWebGL }); await renderer.init();
  const backend = getRendererBackendName(renderer);
  assert(forceWebGL || backend === 'webgpu', 'actual WebGPU is required');
  renderer.setClearColor('#526574');
  const terrain = new THREE.PlaneGeometry(24, 24, 4, 4).rotateX(-Math.PI / 2).translate(0, 100, 0).toNonIndexed();
  const vertices = terrain.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) vertices.setY(i, vertices.getY(i) + vertices.getX(i) * .15);
  terrain.computeVertexNormals();
  const chunks = [terrain];
  const root = createRoot(canvas);
  let advance!: (time: number) => void, scene!: THREE.Scene;
  await root.configure({ gl: renderer, frameloop: 'never', size: { width: 720, height: 540, top: 0, left: 0 },
    camera: { position: [0, 111, 20], fov: 45 }, onCreated: state => {
      advance = state.advance; scene = state.scene; state.camera.lookAt(0, 100, 0);
    } });
  let tick = 0;
  const step = () => advance(tick += 1 / 60);
  const phase = (age: number) => {
    useFireFieldFxStore.setState(state => ({ fields: state.fields.map(field => ({ ...field, startedAt: performance.now() - age })) }));
    step();
  };
  const flameScale = () => {
    const mesh = scene.getObjectByName('fire-field-wisps') as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4(); mesh.getMatrixAt(0, matrix);
    return new THREE.Vector3().setFromMatrixScale(matrix).y;
  };
  try {
    clearSkillEffects(); useGrenadeFxStore.getState().clear();
    root.render(<><SkillEffects terrain={chunks} /><GrenadeExplosionFxRenderer />
      <mesh geometry={terrain}><meshBasicMaterial color="#68735a" side={THREE.DoubleSide} /></mesh></>);
    for (let i = 0; i < 100 && !scene?.getObjectByName('fire-field-wisps'); i++) await new Promise(resolve => setTimeout(resolve, 20));
    step();
    const nodeCount = scene.children.length;
    queueSkillEffect({ id: 'blast-without-wireframe', playerId: 'other-player', skillId: 'GRENADE_BLAST',
      origin: { x: -1, y: 0, z: 0 }, radius: 7, targets: [{ x: 900, y: 22, z: 0 }] });
    step(); step();
    assert(localEffects.launchVelocity === 22, 'removing the blast visual must preserve its gameplay launch');
    for (const node of scene.children) {
      if (!(node instanceof THREE.InstancedMesh) || Array.isArray(node.material)) continue;
      if ('wireframe' in node.material && node.material.wireframe) assert(node.count === 0, 'blast must not render the wireframe sphere');
    }
    queueSkillEffect({ id: 'remote-rocket', playerId: 'other-player', skillId: 'ROCKET', origin: { x: 0, y: 100, z: 0 }, radius: 14, targets: [] });
    queueSkillEffect({ id: 'remote-grenade-fire', playerId: 'other-player', skillId: 'INFERNO', origin: { x: 0, y: 100, z: 0 }, radius: 4.2, targets: [{ x: 4000, y: 0, z: 0 }] });
    step(); step();
    assert(useGrenadeFxStore.getState().explosions.at(-1)?.scale === 2, 'remote RPG event must create a radius-scaled local explosion');
    assert(useFireFieldFxStore.getState().fields[0]?.durationMs === 4000, 'remote grenade field must use server duration');
    phase(500);
    const small = createFireFieldLayout(useFireFieldFxStore.getState().fields[0], getSharedTerrainSurfaceIndex(chunks));
    assert(small.every(sample => sample.visible && Math.abs(sample.position.y - 100 - sample.position.x * .15 - .045 * Math.sqrt(1 + .15 ** 2)) < .002), 'all ground samples must follow the real sloped terrain');
    const smallExtent = Math.max(...small.map(sample => Math.hypot(sample.position.x, sample.position.z)));
    // A full queue of unrelated skills must not evict a persistent damaging field.
    for (let i = 0; i < 64; i++) queueSkillEffect({ id: `short-${i}`, playerId: 'other-player', skillId: 'CRIT', origin: { x: 0, y: 100, z: 0 }, radius: 1, targets: [] });
    step(); step();
    assert(useFireFieldFxStore.getState().fields.length === 1, 'short skill bursts cannot evict the active field');
    phase(4100);
    assert(useFireFieldFxStore.getState().fields.length === 0, 'grenade fire expires at four seconds');
    queueSkillEffect({ id: 'remote-rpg-inferno', playerId: 'other-player', skillId: 'INFERNO', origin: { x: 0, y: 100, z: 0 }, radius: 8.4, targets: [{ x: 6000, y: 0, z: 0 }] });
    step(); step(); phase(500);
    const large = createFireFieldLayout(useFireFieldFxStore.getState().fields[0], getSharedTerrainSurfaceIndex(chunks));
    const largeExtent = Math.max(...large.map(sample => Math.hypot(sample.position.x, sample.position.z)));
    assert(largeExtent > smallExtent * 1.95, 'doubling the radius must double the field footprint');
    useGrenadeFxStore.getState().clear();
    for (let i = 0; i < 8; i++) {
      phase(500);
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }
    phase(500); const fullHeight = flameScale();
    const screenshot = canvas.toDataURL('image/png');
    const capture = document.createElement('canvas'); capture.width = canvas.width; capture.height = canvas.height;
    const context = capture.getContext('2d')!; context.drawImage(canvas, 0, 0);
    const pixels = context.getImageData(0, 0, capture.width, capture.height).data;
    let firePixels = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 220 && pixels[i + 1] > 80 && pixels[i + 2] < 210) firePixels++;
    }
    assert(firePixels > 1000, 'ground flames and emissive embers must actually be visible');
    phase(1600); assert(Math.abs(flameScale() - fullHeight) > .01, 'flames must animate during the field lifetime');
    context.clearRect(0, 0, capture.width, capture.height); context.drawImage(canvas, 0, 0);
    const flowingPixels = context.getImageData(0, 0, capture.width, capture.height).data;
    let changedPixels = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (Math.abs(pixels[i] - flowingPixels[i]) + Math.abs(pixels[i + 1] - flowingPixels[i + 1]) > 35) changedPixels++;
    }
    assert(changedPixels > 5000, 'the continuous fire surface must visibly flow over time');
    phase(5900); assert(flameScale() < fullHeight * .4, 'flames shrink just before the server expiry');
    phase(6100);
    assert(useFireFieldFxStore.getState().fields.length === 0, 'RPG inferno expires at six seconds');
    for (const node of scene.children) {
      if (!node.name.startsWith('fire-field-')) continue;
      if (node instanceof THREE.InstancedMesh) assert(node.count === 0, 'no lingering fire instances');
      else assert((node as THREE.Mesh).geometry.drawRange.count === 0, 'expired fire surface must not render');
    }
    assert(scene.children.length === nodeCount, 'fields must reuse persistent scene pools');
    return { backend, kind: 'fire-field-flow', screenshot, firePixels, changedPixels, smallExtent, largeExtent,
      passed: ['blast wireframe removed with gameplay launch preserved', 'remote RPG explosion', 'remote grenade and RPG fire events', 'server radius and duration', 'sloped terrain projection', 'persistent field isolation', 'flowing fire surface', 'rim wisp animation', 'shrink on expiry', 'pool cleanup'] };
  } finally {
    clearSkillEffects(); useGrenadeFxStore.getState().clear(); root.unmount();
    await new Promise(resolve => setTimeout(resolve, 600)); renderer.dispose(); canvas.remove(); terrain.dispose();
  }
}

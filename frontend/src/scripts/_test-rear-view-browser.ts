import * as THREE from 'three/webgpu';
import { RearViewPass } from '../features/camera/rearView/RearViewPass';
import { updateRearViewCamera } from '../features/camera/rearView/rearViewCamera';
import { getRendererBackendName } from '../features/graphic/renderer/rendererCapabilities';
import { createDefaultRearViewSettings } from '../features/accounts/settings/constants';
import type { RearViewSettings } from '../features/accounts/settings/types';
import { createWorld } from 'koota';
import { Cullable } from '../core/traits/Cullable';
import { createGeometryCullingTarget, updateCullingSystem } from '../core/systems/updateCullingSystem';
import { withRearViewCulling } from '../features/camera/rearView/withRearViewCulling';
import { getRearViewRect } from '../features/camera/rearView/rearViewLayout';
import { prepareGameplayObjects } from '../features/graphic/gpuPreparation/gameplayPreparation';
import { registerSceneViewPreparation } from '../features/graphic/gpuPreparation/sceneViewPreparation';
import { withGameplayBackground } from '../features/graphic/gpuPreparation/gameplayBackgroundPreparation';
import { withLandingSceneView } from '../features/graphic/gpuPreparation/landingScenePreparation';

/** Isolated GPU fixture: exercise the actual pass without loading the combat planet. */
export async function testRearViewBrowser(forceWebGL = false) {
  const assert = (condition: boolean, message: string) => { if (!condition) throw new Error(message); };
  const renderer = new THREE.WebGPURenderer({ forceWebGL, antialias: false });
  renderer.setSize(640, 480);
  renderer.setPixelRatio(1);
  document.body.style.margin = '0';
  document.body.replaceChildren(renderer.domElement);
  await renderer.init();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#203040');
  const geometry = new THREE.BoxGeometry(1.5, 1.5, 1.5);
  const materials: THREE.MeshBasicNodeMaterial[] = [];
  const add = (color: string, x: number, z: number) => {
    const material = new THREE.MeshBasicNodeMaterial({ color }); materials.push(material);
    const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, 1, z); scene.add(mesh); return mesh;
  };
  const red = add('#ff0000', -2, 6);
  const green = add('#00ff00', 2, 6);
  add('#0000ff', 0, -6);
  const local = add('#ff00ff', 0, 3); local.userData.excludeFromRearView = true;
  const weapon = add('#ffff00', 0, 2); weapon.userData.excludeFromRearView = true;
  const camera = new THREE.PerspectiveCamera(75, 640 / 480, 0.05, 100);
  camera.position.set(0, 1, 0); camera.updateMatrixWorld();
  const pass = new RearViewPass();
  const idleMaterial = new THREE.MeshBasicNodeMaterial({ color: '#ffaa33' }); materials.push(idleMaterial);
  const idlePool = new THREE.InstancedMesh(geometry, idleMaterial, 64);
  idlePool.count = 0; idlePool.frustumCulled = false;
  const idleGroup = new THREE.Group(); idleGroup.visible = false; idleGroup.userData.prepareForGameplay = true;
  const idleNested = new THREE.Group(); idleNested.visible = false; idleNested.add(idlePool);
  idleGroup.add(idleNested); scene.add(idleGroup);
  const output = new THREE.RenderTarget(640, 480);
  const world = createWorld();
  for (const mesh of [red, green]) world.spawn(Cullable(createGeometryCullingTarget(mesh, scene, geometry,
    { occluderRadius: 0, insideBehavior: 'show', frustumCulling: true })));
  updateCullingSystem(world, camera, scene);
  assert(!red.visible && !green.visible, 'main camera must cull the rear-only objects in this fixture');
  const renderRear = (now: number, presentation?: Parameters<RearViewPass['render']>[3]) => {
    const render = () => pass.render(renderer, scene, now, presentation);
    if (pass.needsUpdate(now)) withRearViewCulling(world, pass.camera, render); else render();
    assert(!red.visible && !green.visible, 'rear rendering must restore main camera visibility');
  };
  try {
    renderer.setRenderTarget(output);
    renderer.render(scene, camera);
    updateRearViewCamera(pass.camera, camera, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
    const beforePreparation = Array.from(await renderer.readRenderTargetPixelsAsync(output, 320, 240, 1, 1));
    let compilation: Promise<void> | undefined;
    const preparationStarted = performance.now();
    withRearViewCulling(world, pass.camera, () => {
      compilation = withLandingSceneView(scene, () => pass.render(renderer, scene, -100, undefined, true), true, true);
    });
    await compilation;
    await renderer.readRenderTargetPixelsAsync(pass.target, 0, 0, 1, 1);
    const preparationMs = performance.now() - preparationStarted;
    assert(renderer.getRenderTarget() === output && renderer.autoClear, 'preparation must restore renderer state');
    assert(!red.visible && !green.visible && local.visible && weapon.visible, 'preparation must restore scene visibility');
    assert(!idleGroup.visible && !idleNested.visible, 'preparation must restore inactive effect groups');
    const afterPreparation = Array.from(await renderer.readRenderTargetPixelsAsync(output, 320, 240, 1, 1));
    assert(JSON.stringify(beforePreparation) === JSON.stringify(afterPreparation), 'preparation must not draw over the visible output');
    const backend = renderer.backend as unknown as { createRenderPipeline: (...args: unknown[]) => void };
    const createPipeline = backend.createRenderPipeline;
    let firstWarmPipelines = 0;
    const firstWarmObjects: string[] = [];
    backend.createRenderPipeline = function (...args) {
      firstWarmPipelines++;
      const draw = args[0] as { object: THREE.Object3D; camera: THREE.Camera; material: THREE.Material; pipeline: { cacheKey: string }; context: unknown };
      firstWarmObjects.push(`${draw.camera.name || draw.camera.type}:${draw.object.type}:${draw.material.type}:v${draw.material.version}:${draw.pipeline.cacheKey}`);
      return createPipeline.apply(this, args);
    };
    const firstWarmStarted = performance.now();
    idleGroup.visible = true;
    idleNested.visible = true;
    renderRear(0);
    const firstWarmCpuSubmitMs = performance.now() - firstWarmStarted;
    backend.createRenderPipeline = createPipeline;
    assert(firstWarmPipelines === 0, `first rear frame created ${firstWarmPipelines} pipelines after preparation: ${firstWarmObjects}`);
    assert(renderer.getRenderTarget() === output && renderer.autoClear, 'render target and autoClear restoration');
    assert(local.visible && weapon.visible, 'local model and weapon visibility restoration');
    const projectedRed = red.position.clone().project(pass.camera);
    const projectedGreen = green.position.clone().project(pass.camera);
    assert(projectedGreen.x < 0 && projectedRed.x > 0, 'rear view must not mirror left and right');
    const read = async (target: THREE.RenderTarget, x: number, y: number) => {
      const pixel = await renderer.readRenderTargetPixelsAsync(target, x, y, 1, 1);
      return Array.from(pixel as Uint16Array | Uint8Array, value => target.texture.type === THREE.HalfFloatType ? THREE.DataUtils.fromHalfFloat(value) : value / 255);
    };
    const redPixel = await read(pass.target, Math.floor((projectedRed.x + 1) * 256), 80);
    const greenPixel = await read(pass.target, Math.floor((projectedGreen.x + 1) * 256), 80);
    const centerPixel = await read(pass.target, 256, 80);
    assert(redPixel[0] > 0.8 && redPixel[1] < 0.1, `rear red target missing: ${redPixel}`);
    assert(greenPixel[1] > 0.8 && greenPixel[0] < 0.1, `rear green target missing: ${greenPixel}`);
    assert(centerPixel[0] < 0.1 && centerPixel[1] < 0.1 && centerPixel[2] < 0.1, 'local model/weapon must not appear in the rear target');
    const mainPixel = await read(output, 320, 240);
    assert(mainPixel[2] > 0.8 && mainPixel[0] < 0.1, `main view was cleared or overwritten: ${mainPixel}`);
    // Prove the sampled texture is actually composited, rather than only rendered offscreen.
    const mirrorX = Math.floor(320 + projectedRed.x * 150);
    const mirrorTopY = Math.floor(100 + 93.75 / 2);
    const candidateRows = [mirrorTopY, 480 - mirrorTopY - 1];
    const compositePixels = await Promise.all(candidateRows.map(y => read(output, mirrorX, y)));
    assert(compositePixels.some(pixel => pixel[0] > 0.8 && pixel[1] < 0.1), `rear texture was not composited: ${compositePixels}`);
    const originalRender = renderer.render.bind(renderer);
    let rearRenders = 0;
    renderer.render = (value, view) => { if (value === scene) rearRenders++; originalRender(value, view); };
    renderRear(25);
    assert(rearRenders === 0, 'cached rear image must be reused between 20Hz updates');
    renderRear(50);
    assert(rearRenders === 1, 'rear image must refresh after 50ms');
    renderer.render = originalRender;
    const readScreen = (x: number, topY: number) => read(output, x,
      getRendererBackendName(renderer) === 'webgl2' ? 479 - topY : topY);
    const drawPresentation = (now: number, aimBlend: number, rearHitUntil: number, settings?: RearViewSettings) => {
      renderer.setRenderTarget(output);
      renderer.render(scene, camera);
      renderRear(now, { aimBlend, rearHitUntil, settings });
    };
    const originalCameraRotation = camera.quaternion.clone();
    drawPresentation(100, 1, 0);
    const aimedX = Math.floor(320 + projectedRed.x * 120);
    const aimedY = Math.floor(100 + 75 / 2);
    const aimedPixel = await readScreen(aimedX, aimedY);
    assert(aimedPixel[0] > 0.5 && aimedPixel[0] < 0.8 && aimedPixel[1] < 0.1,
      `aimed mirror must blend at 65% opacity without a solid frame behind it: ${aimedPixel}`);
    const outsideAimedFrame = await readScreen(180, 99);
    assert(outsideAimedFrame[0] < 0.1 && outsideAimedFrame[1] < 0.1, 'aimed frame must shrink around the top-centre anchor');
    drawPresentation(150, 1, 350);
    const flashPixel = await readScreen(320, 99);
    assert(flashPixel[0] > 0.8 && flashPixel[1] < 0.15, `rear hit must light the frame red: ${flashPixel}`);
    drawPresentation(350, 1, 350);
    const expiredFlashPixel = await readScreen(320, 99);
    assert(expiredFlashPixel[0] < 0.7 && expiredFlashPixel[1] > 0.2, `frame flash must expire after 200ms: ${expiredFlashPixel}`);
    drawPresentation(400, 0, 350);
    const restoredPixel = await readScreen(mirrorX, mirrorTopY);
    assert(restoredPixel[0] > 0.8 && restoredPixel[1] < 0.1, 'leaving aim restores the normal mirror size and opacity');
    assert(camera.quaternion.equals(originalCameraRotation), 'presentation must not rotate the main camera');
    for (const [index, position] of (['top-left', 'top-center', 'top-right'] as const).entries()) {
      const settings: RearViewSettings = { ...createDefaultRearViewSettings(), position,
        size: index === 0 ? 'small' : 'large', horizontalOffset: index === 0 ? 0.1 : -0.1, topMargin: 0.25 };
      for (const aimBlend of [0, 1]) {
        drawPresentation(500 + index * 100 + aimBlend * 50, aimBlend, 0, settings);
        const rect = getRearViewRect(640, 480, aimBlend ? 0.8 : 1, settings);
        const pixel = await readScreen(Math.floor(rect.left + rect.width * (projectedRed.x + 1) / 2), Math.floor(rect.top + rect.height / 2));
        assert(pixel[0] > (aimBlend ? 0.5 : 0.8) && pixel[1] < 0.1, `configured ${position} mirror missing: ${pixel}`);
      }
    }
    let disabledRenders = 0;
    renderer.render = (value, view) => { disabledRenders++; originalRender(value, view); };
    renderRear(800, { aimBlend: 0, rearHitUntil: 0, settings: { ...createDefaultRearViewSettings(), enabled: false } });
    assert(disabledRenders === 0, 'disabled preference must suppress all GPU work');
    renderer.render = originalRender;
    drawPresentation(850, 0, 0, createDefaultRearViewSettings());
    // Readback is only for this test preview; the runtime pass keeps the texture on the GPU.
    const pixels = await renderer.readRenderTargetPixelsAsync(output, 0, 0, 640, 480);
    const preview = document.createElement('canvas'); preview.width = 640; preview.height = 480;
    const context = preview.getContext('2d')!;
    const image = context.createImageData(640, 480);
    const flipY = getRendererBackendName(renderer) === 'webgl2';
    for (let row = 0; row < 480; row++) {
      const sourceRow = flipY ? 479 - row : row;
      image.data.set((pixels as Uint8Array).subarray(sourceRow * 640 * 4, (sourceRow + 1) * 640 * 4), row * 640 * 4);
    }
    context.putImageData(image, 0, 0);
    document.body.replaceChildren(preview);
    const warmScene = new THREE.Scene();
    const hiddenGeometry = new THREE.SphereGeometry(0.055, 8, 6);
    const hiddenMaterial = new THREE.MeshBasicNodeMaterial({ color: '#ffbd7d', transparent: true, opacity: 0.75, depthWrite: false });
    const hidden = new THREE.InstancedMesh(hiddenGeometry, hiddenMaterial, 80);
    hidden.visible = false; hidden.userData.prepareForGameplay = true; warmScene.add(hidden);
    const litMaterial = new THREE.MeshStandardNodeMaterial({ color: '#293136', roughness: 0.55 });
    const lit = new THREE.Mesh(hiddenGeometry, litMaterial);
    lit.visible = false; lit.userData.prepareForGameplay = true; warmScene.add(lit);
    const fill = new THREE.DirectionalLight(0xffffff, 2.2); fill.name = 'planet-select-camera-fill';
    const moon = new THREE.DirectionalLight(0xaabbff, 0.2); moon.name = 'lobby-moon-light';
    warmScene.add(fill, moon, new THREE.HemisphereLight(0xffffff, 0x444444, 1));
    const celestialScene = new THREE.Scene();
    const gameplayView = <T>(operation: () => T) => withGameplayBackground(warmScene, celestialScene, operation);
    let hiddenSubmissions = 0;
    const unregister = registerSceneViewPreparation(warmScene, async () => {}, () => {
      hiddenSubmissions++; renderer.render(warmScene, camera); return Promise.resolve();
    });
    let firstHiddenPipelines = 0;
    const hiddenStarted = performance.now();
    try {
      await prepareGameplayObjects(warmScene, camera, gameplayView, () => false);
      await renderer.readRenderTargetPixelsAsync(output, 0, 0, 1, 1);
      assert(!hidden.visible, 'hidden preparation must restore visibility');
      assert(fill.visible && moon.visible, 'preparation must restore lobby lights');
      await prepareGameplayObjects(warmScene, camera, gameplayView, () => false);
      assert(hiddenSubmissions === 1, 'cached hidden preparation must not submit GPU work again');
      backend.createRenderPipeline = function (...args) { firstHiddenPipelines++; return createPipeline.apply(this, args); };
      hidden.visible = true; hidden.count = 2; hidden.frustumCulled = false;
      lit.visible = true; lit.frustumCulled = false;
      fill.visible = false; moon.visible = false;
      renderer.render(warmScene, camera);
      assert(firstHiddenPipelines === 0, 'gameplay reveal must reuse pipelines after lobby lights disappear');
    } finally {
      backend.createRenderPipeline = createPipeline; unregister(); hidden.dispose(); hiddenGeometry.dispose(); hiddenMaterial.dispose(); litMaterial.dispose();
    }
    const hiddenPreparationMs = performance.now() - hiddenStarted;
    return { backend: getRendererBackendName(renderer), preparationMs, firstWarmCpuSubmitMs, firstWarmPipelines, hiddenPreparationMs, firstHiddenPipelines,
      passed: ['offscreen preparation', 'no pipelines on first prepared frame', 'rear targets', 'no mirror flip', 'local model exclusion', 'main preservation', 'GPU composite', '20Hz cache', 'state restoration', 'aim scale and opacity', 'rear hit flash and expiry', 'aim restoration', 'configured layouts and sizes', 'disabled rendering'] };
  } finally {
    renderer.setRenderTarget(null);
    world.destroy();
    pass.dispose(); output.dispose(); geometry.dispose(); materials.forEach(material => material.dispose());
    idlePool.dispose();
    renderer.dispose();
  }
}

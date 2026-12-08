import * as THREE from 'three/webgpu';
import { createScenePasses } from '../features/graphic/postprocessing/scenePasses';
import { RearViewPass } from '../features/camera/rearView/RearViewPass';
import { updateRearViewCamera } from '../features/camera/rearView/rearViewCamera';
import { getRendererBackendName } from '../features/graphic/renderer/rendererCapabilities';

/** Read the final canvas, including Three's screen tone/color conversion path. */
export async function testRearViewCanvasBrowser(forceWebGL: boolean) {
  const renderer = new THREE.WebGPURenderer({ forceWebGL, antialias: false });
  await renderer.init(); renderer.setSize(640, 480); renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.body.replaceChildren(renderer.domElement);
  const capture = document.createElement('canvas'); capture.width = 640; capture.height = 480;
  const context = capture.getContext('2d', { willReadFrequently: true })!;
  const read = (x: number, y: number) => {
    // Synchronous capture before the compositor can discard a non-preserved drawing buffer.
    context.drawImage(renderer.domElement, 0, 0);
    return Array.from(context.getImageData(x, y, 1, 1).data);
  };
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#203040');
  const geometry = new THREE.BoxGeometry(1.5, 1.5, 1.5);
  const frontMaterial = new THREE.MeshBasicNodeMaterial({ color: '#0000ff' });
  const rearMaterial = new THREE.MeshBasicNodeMaterial({ color: '#ff0000' });
  const front = new THREE.Mesh(geometry, frontMaterial); front.position.set(0, 1, -6);
  const back = new THREE.Mesh(geometry, rearMaterial); back.position.set(-2, 1, 6); scene.add(front, back);
  const markerGeometry = new THREE.BoxGeometry(.5, .5, .5);
  const upperMaterial = new THREE.MeshBasicNodeMaterial({ color: '#ffff00' });
  const lowerMaterial = new THREE.MeshBasicNodeMaterial({ color: '#00ffff' });
  const upper = new THREE.Mesh(markerGeometry, upperMaterial); upper.position.set(0, 2.2, 6);
  const lower = new THREE.Mesh(markerGeometry, lowerMaterial); lower.position.set(0, -.2, 6);
  scene.add(upper, lower);
  const camera = new THREE.PerspectiveCamera(75, 640 / 480, .05, 100);
  camera.position.set(0, 1, 0); camera.updateMatrixWorld();
  const passes = createScenePasses(scene, camera, true);
  const post = new THREE.PostProcessing(renderer, passes.scenePass.getTextureNode());
  // A previous direct render (loading/preview) leaves the renderer's internal
  // output-conversion target populated. Main post-processing bypasses that target.
  const previousScene = new THREE.Scene(); previousScene.background = new THREE.Color('#ff00ff');
  renderer.render(previousScene, camera);
  const modes: string[] = [];
  try {
    for (const postProcessing of [true, false]) {
      const mirror = new RearViewPass();
      updateRearViewCamera(mirror.camera, camera, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
      try {
        for (const [index, now] of [0, 25, 50, 75].entries()) {
          await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
          renderer.setRenderTarget(null);
          frontMaterial.color.set(index % 2 ? '#00ff00' : '#0000ff');
          if (postProcessing) post.render(); else renderer.render(scene, camera);
          const beforeCenter = read(320, 240), beforeCorner = read(20, 300);
          if (Math.max(...beforeCenter.slice(0, 3)) < 100) throw new Error('Main canvas fixture did not render');
          await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
          renderer.setRenderTarget(null);
          if (postProcessing) post.render(); else renderer.render(scene, camera);
          mirror.render(renderer, scene, now, { aimBlend: index === 3 ? 1 : 0, rearHitUntil: 0 });
          const afterCenter = read(320, 240), afterCorner = read(20, 300);
          if (beforeCenter.some((value, channel) => Math.abs(value - afterCenter[channel]) > 2)
            || beforeCorner.some((value, channel) => Math.abs(value - afterCorner[channel]) > 2)) {
            throw new Error(`Main canvas overwritten: post=${postProcessing}, frame=${now}, before=${beforeCenter}, after=${afterCenter}, cornerBefore=${beforeCorner}, cornerAfter=${afterCorner}`);
          }
          const projected = back.position.clone().project(mirror.camera);
          const width = index === 3 ? 240 : 300;
          const pixel = read(Math.floor(320 + projected.x * width / 2), Math.floor(100 + width / 3.2 / 2));
          if (pixel[0] < 100 || pixel[0] <= pixel[1] * 2) throw new Error(`Mirror missing from canvas: ${pixel}`);
          const markerPixel = (marker: THREE.Mesh) => {
            const point = marker.position.clone().project(mirror.camera);
            return read(Math.floor(320 + point.x * width / 2), Math.floor(100 + (1 - point.y) * width / 3.2 / 2));
          };
          const topPixel = markerPixel(upper), bottomPixel = markerPixel(lower);
          if (topPixel[0] < 100 || topPixel[1] < 100 || topPixel[0] < topPixel[2] * 1.5
            || bottomPixel[1] < 100 || bottomPixel[2] < 100 || bottomPixel[2] < bottomPixel[0] * 1.3)
            throw new Error(`Rear image upside down: backend=${getRendererBackendName(renderer)}, top=${topPixel}, bottom=${bottomPixel}`);
          if (renderer.toneMapping !== THREE.ACESFilmicToneMapping || renderer.outputColorSpace !== THREE.SRGBColorSpace || !renderer.autoClear)
            throw new Error('Canvas output settings were not restored');
        }
        modes.push(postProcessing ? 'post-processing canvas preservation' : 'direct canvas preservation');
      } finally { mirror.dispose(); }
    }
    return { backend: getRendererBackendName(renderer), passed: [...modes, 'upright upper and lower markers', 'stale output buffer isolation', 'fresh and cached mirrors', 'aim transparency', 'output conversion restoration'] };
  } finally {
    renderer.setRenderTarget(null); post.dispose(); passes.retire(); geometry.dispose(); frontMaterial.dispose(); rearMaterial.dispose();
    markerGeometry.dispose(); upperMaterial.dispose(); lowerMaterial.dispose();
    renderer.dispose();
  }
}

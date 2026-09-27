import { Color, OrthographicCamera, RenderTarget, Scene } from 'three';
import { PostProcessing, WebGPURenderer } from 'three/webgpu';
import { pass } from 'three/tsl';
import { withPreparationOutput } from '@/features/graphic/gpuPreparation/preparationOutput';

export async function testPreparationOutput() {
  const renderer = new WebGPURenderer({ antialias: false });
  await renderer.init();
  renderer.setSize(16, 16);
  document.body.append(renderer.domElement);
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, .1, 10);
  const scenePass = pass(scene, camera);
  const post = new PostProcessing(renderer, scenePass);
  const preparation = new RenderTarget(16, 16, { depthBuffer: false });
  const capture = document.createElement('canvas');
  capture.width = capture.height = 16;
  const context = capture.getContext('2d')!;
  const pixel = () => {
    context.drawImage(renderer.domElement, 0, 0);
    return [...context.getImageData(8, 8, 1, 1).data];
  };
  try {
    await new Promise<void>((resolve, reject) => requestAnimationFrame(() => {
      try {
        scene.background = new Color('red');
        post.render();
        const before = pixel();
        scene.background.set('lime');
        withPreparationOutput(renderer, preparation, () => post.render());
        const after = pixel();
        if (before[0] < 200 || before[1] > 10) throw new Error(`초기 프레임 확인 실패: ${before}`);
        if (String(before) !== String(after)) throw new Error(`준비 렌더가 화면 변경: ${before} → ${after}`);
        if (renderer.getRenderTarget() !== null) throw new Error('렌더 타깃 복원 실패');
        resolve();
      } catch (error) { reject(error); }
    }));
    const prepared = await renderer.readRenderTargetPixelsAsync(preparation, 8, 8, 1, 1);
    if (prepared[1] < 200 || prepared[0] > 10) throw new Error(`준비 버퍼 렌더 실패: ${prepared}`);
    try {
      withPreparationOutput(renderer, preparation, () => { throw new Error('expected'); });
    } catch { /* 예외 시 타깃 복원 확인 */ }
    if (renderer.getRenderTarget() !== null) throw new Error('실패 후 렌더 타깃 복원 실패');
    return 'PASS: 실제 WebGPU 후처리 준비 출력 격리 및 예외 복원';
  } finally {
    post.dispose();
    scenePass.dispose();
    preparation.dispose();
    renderer.domElement.remove();
    renderer.dispose();
  }
}

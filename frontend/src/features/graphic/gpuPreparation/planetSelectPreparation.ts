import type { Camera, Scene } from 'three';
import { prepareSceneInBatches } from './sceneBatchPreparation';
import { yieldToLoadingTask } from '@/global/utils/loadingScheduler';

interface PreviewRenderer {
  render: (scene: Scene, camera: Camera) => void;
}

export function arePlanetSelectPreviewMeshesReady(scene: Scene): boolean {
  return [
    'preview-terrain-meshes',
    'snow-shell-meshes',
    'preview-water-meshes',
    'preview-ice-plates',
  ].every((name) => scene.getObjectByName(name)?.userData.prepared === true);
}

export async function preparePlanetSelectVisuals(
  scene: Scene,
  camera: Camera,
  renderer: PreviewRenderer,
  prepareView: (scene: Scene, camera: Camera) => Promise<void>,
  isCancelled: () => boolean = () => false,
): Promise<void> {
  const variants = [
    scene.getObjectByName('landing-planet-content'),
    scene.getObjectByName('planet-select-ember'),
    scene.getObjectByName('planet-select-violet'),
  ].filter((object) => object !== undefined);
  const visibility = variants.map((object) => object.visible);
  try {
    // 각 선택지의 버퍼 업로드·텍스처·실제 렌더 완료까지 확인
    for (const variant of variants) {
      if (isCancelled()) return;
      variants.forEach((object) => { object.visible = object === variant; });
      // 선택지별 GPU 바인딩을 작은 실제 렌더 배치로 준비
      await prepareSceneInBatches(scene, camera, null, () => renderer.render(scene, camera), isCancelled);
      if (isCancelled()) return;
      await prepareView(scene, camera);
      variants.forEach((object, index) => { object.visible = visibility[index]; });
      await yieldToLoadingTask();
      await yieldToLoadingTask();
      if (isCancelled()) return;
    }
  } finally {
    variants.forEach((object, index) => { object.visible = visibility[index]; });
  }
  if (!isCancelled()) await prepareView(scene, camera);
}

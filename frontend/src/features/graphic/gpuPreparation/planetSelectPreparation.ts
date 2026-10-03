import type { Camera, Scene } from 'three';
import { prepareSceneInBatches } from './sceneBatchPreparation';
import { yieldToLoadingTask } from '@/global/utils/loadingScheduler';
import { markLoading } from '@/global/utils/loadingMetrics';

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
  // 준비용 선택지는 렌더 호출 동안에만 공개하고 프레임 대기 전 원상복구
  for (const variant of variants) {
    if (isCancelled()) return;
    const withVariant = <T,>(operation: () => T): T => {
      const visibility = variants.map((object) => object.visible);
      variants.forEach((object) => { object.visible = object === variant; });
      try { return operation(); }
      finally { variants.forEach((object, index) => { object.visible = visibility[index]; }); }
    };
    // 선택지별 GPU 바인딩을 작은 실제 렌더 배치로 준비
    await prepareSceneInBatches(scene, camera, null, () => renderer.render(scene, camera), isCancelled, () => true, withVariant);
    if (isCancelled()) return;
    await withVariant(() => prepareView(scene, camera));
    await yieldToLoadingTask();
    await yieldToLoadingTask();
    if (isCancelled()) return;
    markLoading(`preview-gpu:${variant.name}`);
  }
  if (!isCancelled()) await prepareView(scene, camera);
}

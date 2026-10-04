import type { Camera, Scene } from 'three';
import { prepareSceneInBatches } from './sceneBatchPreparation';
import { yieldToLoadingTask } from '@/global/utils/loadingScheduler';
import { markLoading } from '@/global/utils/loadingMetrics';

interface PreviewRenderer {
  render: (scene: Scene, camera: Camera) => void;
}

/** 행성 선택 화면의 미리보기 모델. 순서는 선택 화면의 행성 인덱스(Snow, Ember, Violet)와 같다. */
export const PLANET_SELECT_PREVIEW_VARIANTS = [
  'landing-planet-content',
  'planet-select-ember',
  'planet-select-violet',
] as const;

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
  {
    firstIndex = 0,
    isPrepared = () => false,
    onPrepared = () => undefined,
  }: {
    /** 먼저 준비할 행성. 선택 화면에 처음 보일 행성을 앞에 둔다. */
    firstIndex?: number;
    /** 이미 준비한 행성은 다시 준비하지 않는다 */
    isPrepared?: (index: number) => boolean;
    /** 행성 하나의 준비가 끝날 때마다 호출. 끝나기를 기다린 뒤 다음 행성을 준비한다. */
    onPrepared?: (index: number) => void | Promise<void>;
  } = {},
): Promise<void> {
  const variants = PLANET_SELECT_PREVIEW_VARIANTS
    .map((name, index) => ({ index, object: scene.getObjectByName(name) }))
    .filter((variant) => variant.object !== undefined)
    .map((variant) => ({ index: variant.index, object: variant.object! }))
    .sort((a, b) => Number(b.index === firstIndex) - Number(a.index === firstIndex));
  const objects = variants.map((variant) => variant.object);
  // 준비용 선택지는 렌더 호출 동안에만 공개하고 프레임 대기 전 원상복구
  for (const { index, object: variant } of variants) {
    if (isCancelled()) return;
    if (isPrepared(index)) continue;
    const withVariant = <T,>(operation: () => T): T => {
      const visibility = objects.map((object) => object.visible);
      objects.forEach((object) => { object.visible = object === variant; });
      try { return operation(); }
      finally { objects.forEach((object, objectIndex) => { object.visible = visibility[objectIndex]; }); }
    };
    // 선택지별 GPU 바인딩을 작은 실제 렌더 배치로 준비
    await prepareSceneInBatches(scene, camera, null, () => renderer.render(scene, camera), isCancelled, () => true, withVariant);
    if (isCancelled()) return;
    await withVariant(() => prepareView(scene, camera));
    await yieldToLoadingTask();
    await yieldToLoadingTask();
    if (isCancelled()) return;
    markLoading(`preview-gpu:${variant.name}`);
    await onPrepared(index);
  }
  if (!isCancelled()) await prepareView(scene, camera);
}

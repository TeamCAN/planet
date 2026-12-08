import { Camera, Object3D, Scene } from 'three';
import { areLoadingTasksPaced } from '@/global/utils/loadingScheduler';
import { createPreparationBudget } from './preparationBudget';

const describePreparationFailure = (error: unknown) => error instanceof Error ? error.message : String(error);

export async function prepareSceneInBatches(
  scene: Scene,
  camera: Camera,
  compile: (() => Promise<unknown>) | null,
  render?: () => void | Promise<unknown>,
  isCancelled: () => boolean = () => false,
  include: (object: Object3D) => boolean = () => true,
  withView: <T>(operation: () => T) => T = (operation) => operation(),
): Promise<void> {
  const objects: Object3D[] = [];
  scene.traverse((object) => {
    if ('geometry' in object && 'material' in object) objects.push(object);
  });
  const eligible: Object3D[] = [];
  withView(() => scene.traverseVisible((object) => {
    if ('geometry' in object && 'material' in object && camera.layers.test(object.layers) && include(object)) eligible.push(object);
  }));
  // Loading/culling can change the live visibility between batches. Capture it
  // for each synchronous submission, never restore a snapshot from an earlier frame.
  const withVisibility = <T,>(operation: () => T): T => {
    const visibility = objects.map((object) => object.visible);
    try { return operation(); }
    finally { objects.forEach((object, index) => { object.visible = visibility[index]; }); }
  };
  const select = (start: number, end: number) => {
    const selected = new Set(eligible.slice(start, end));
    objects.forEach((object) => { object.visible = selected.has(object); });
  };
  const yieldWithinBudget = createPreparationBudget();
  let batchSize = 4;
  // compileAsync의 렌더러 상태 공유를 고려해 각 배치 완료 후 다음 배치 준비
  for (let start = 0; compile && start < Math.max(1, eligible.length);) {
    if (isCancelled()) return;
    const end = start + batchSize;
    // 같은 material도 메시별 버퍼·바인딩 준비가 필요하므로 전체 객체 제출
    const representatives = new Set(eligible.slice(start, end));
    const startedAt = performance.now();
    let compilation: Promise<unknown> | undefined;
    try {
      compilation = withVisibility(() => {
        objects.forEach((object) => { object.visible = representatives.has(object); });
        if (representatives.size || eligible.length === 0) return withView(compile);
      });
    } catch (error) {
      throw new Error(`GPU preparation batch ${start}-${Math.min(end, eligible.length)}: ${[...representatives].map((object) => object.name || object.type).join(', ')}: ${describePreparationFailure(error)}`, { cause: error });
    }
    if (compilation) {
      try { await compilation; }
      catch (error) {
        throw new Error(`GPU preparation batch ${start}-${Math.min(end, eligible.length)}: ${[...representatives].map((object) => object.name || object.type).join(', ')}: ${describePreparationFailure(error)}`, { cause: error });
      }
    }
    start = end;
    if (!representatives.size && eligible.length !== 0) continue;
    const compileMs = performance.now() - startedAt;
    if (areLoadingTasksPaced()) {
      if (compileMs > 12) batchSize = Math.max(1, Math.floor(batchSize / 2));
      else if (compileMs < 6) batchSize = Math.min(4, batchSize + 1);
    } else if (compileMs > 15) batchSize = 1;
    else if (compileMs < 8) batchSize = Math.min(32, batchSize * 2);
    await yieldWithinBudget(start < eligible.length || Boolean(render && eligible.length));
  }
  if (!render) return;
  batchSize = 4;
  // GPU 프로그램 준비 완료 후 실제 렌더와 버퍼 업로드를 프레임별 분산
  for (let start = 0; start < eligible.length;) {
    if (isCancelled()) return;
    const end = start + batchSize;
    const startedAt = performance.now();
    const fence = withVisibility(() => {
      select(start, end);
      return withView(render);
    });
    const renderMs = performance.now() - startedAt;
    // 이전 GPU 제출 완료 후 다음 배치 진행으로 준비 작업 누적 방지
    if (fence) await fence;
    start = end;
    if (areLoadingTasksPaced()) {
      if (renderMs > 12) batchSize = Math.max(1, Math.floor(batchSize / 2));
      else if (renderMs < 6) batchSize = Math.min(4, batchSize + 1);
    } else if (renderMs > 20) batchSize = 1;
    else if (renderMs < 8) batchSize = Math.min(32, batchSize * 2);
    await yieldWithinBudget(start < eligible.length);
  }
}

import { Camera, type Material, Object3D, Scene } from 'three';

export async function prepareSceneInBatches(
  scene: Scene,
  camera: Camera,
  compile: () => Promise<unknown>,
  render?: () => void | Promise<unknown>,
  isCancelled: () => boolean = () => false,
  include: (object: Object3D) => boolean = () => true,
): Promise<void> {
  const objects: Object3D[] = [];
  scene.traverse((object) => {
    if ('geometry' in object && 'material' in object) objects.push(object);
  });
  const eligible: Object3D[] = [];
  scene.traverseVisible((object) => {
    if ('geometry' in object && 'material' in object && camera.layers.test(object.layers) && include(object)) eligible.push(object);
  });
  const visibility = objects.map((object) => object.visible);
  const transmissionAnchor = !scene.overrideMaterial ? eligible.find((object) => {
    const material = (object as Object3D & { material: Material | Material[] }).material;
    return (Array.isArray(material) ? material : [material]).some((value) => (
      (value as Material & { transmission?: number }).transmission! > 0
    ));
  }) : undefined;
  const anchorCulled = transmissionAnchor?.frustumCulled;
  const restore = () => {
    objects.forEach((object, index) => { object.visible = visibility[index]; });
    if (transmissionAnchor && anchorCulled !== undefined) transmissionAnchor.frustumCulled = anchorCulled;
  };
  const select = (start: number, end: number) => {
    const selected = new Set(eligible.slice(start, end));
    // 얼음의 transmission 사전 패스에도 각 opaque 묶음의 shader·버퍼 준비
    if (transmissionAnchor) { selected.add(transmissionAnchor); transmissionAnchor.frustumCulled = false; }
    objects.forEach((object) => { object.visible = selected.has(object); });
  };
  try {
    let batchSize = 4;
    const pending: Promise<unknown>[] = [];
    let failure: unknown;
    // 초기화된 renderer는 제출 직후 컨텍스트 복구, GPU 컴파일은 묶음별 대기 없이 제출
    for (let start = 0; start < Math.max(1, eligible.length);) {
      if (isCancelled()) return;
      const end = start + batchSize;
      // 같은 material도 메시별 버퍼·바인딩 준비가 필요하므로 전체 객체 제출
      const representatives = new Set(eligible.slice(start, end));
      objects.forEach((object) => { object.visible = representatives.has(object); });
      const startedAt = performance.now();
      if (representatives.size || eligible.length === 0) pending.push(compile().catch((error: unknown) => { failure = error; }));
      restore();
      start = end;
      if (!representatives.size && eligible.length !== 0) continue;
      const compileMs = performance.now() - startedAt;
      if (import.meta.env?.DEV && new URLSearchParams(location.search).has('loading-perf') && compileMs > 30) console.info('[GPU compile batch] ' + JSON.stringify({ objects: [...representatives].map((object) => object.name || object.parent?.name || object.type), compileMs: Math.round(compileMs) }));
      if (compileMs > 15) batchSize = 1;
      else if (compileMs < 8) batchSize = Math.min(16, batchSize + 1);
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    await Promise.all(pending);
    if (failure) throw failure;
    if (!render) return;
    batchSize = 4;
    const renderFences: Promise<unknown>[] = [];
    // GPU 프로그램 준비 완료 후 실제 렌더와 버퍼 업로드를 프레임별 분산
    for (let start = 0; start < eligible.length;) {
      if (isCancelled()) return;
      const end = start + batchSize;
      select(start, end);
      const startedAt = performance.now();
      const fence = render();
      if (fence) renderFences.push(fence.catch((error: unknown) => { failure = error; }));
      const renderMs = performance.now() - startedAt;
      restore();
      if (import.meta.env?.DEV && new URLSearchParams(location.search).has('loading-perf') && renderMs > 30) console.info('[GPU batch] ' + JSON.stringify({ start, total: eligible.length, renderMs: Math.round(renderMs) }));
      start = end;
      if (renderMs > 20) batchSize = 1;
      else if (renderMs < 8) batchSize = Math.min(16, batchSize + 1);
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    }
    await Promise.all(renderFences);
    if (failure) throw failure;
  } finally {
    restore();
    if (transmissionAnchor && anchorCulled !== undefined) transmissionAnchor.frustumCulled = anchorCulled;
  }
}

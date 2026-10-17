import assert from 'node:assert/strict';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three';
import { arePlanetSelectPreviewMeshesReady, preparePlanetSelectVisuals } from '../features/graphic/gpuPreparation/planetSelectPreparation';
import { useEntryUiStore } from '../scenes/stores/useEntryUiStore';
import { waitForLandingResources } from '../scenes/entry/landingReadiness';
import { useSpawnStore } from '../features/spawn/stores/useSpawnStore';

async function main() {
  globalThis.requestAnimationFrame = ((callback: FrameRequestCallback) => setTimeout(() => callback(performance.now()), 0)) as unknown as typeof requestAnimationFrame;
  const scene = new Scene();
  const previewMeshGroups = [
    'preview-terrain-meshes',
    'snow-shell-meshes',
    'preview-water-meshes',
    'preview-ice-plates',
  ].map((name) => {
    const group = new Group();
    group.name = name;
    group.userData.prepared = false;
    scene.add(group);
    return group;
  });
  assert.equal(arePlanetSelectPreviewMeshesReady(scene), false);
  for (const group of previewMeshGroups) {
    group.userData.prepared = true;
    assert.equal(arePlanetSelectPreviewMeshesReady(scene), group === previewMeshGroups.at(-1));
  }
  const variants = ['landing-planet-content', 'planet-select-ember', 'planet-select-violet'].map((name, index) => {
    const group = new Group();
    group.name = name;
    group.visible = index === 1;
    group.add(new Mesh(new BoxGeometry(), new MeshBasicMaterial()));
    scene.add(group);
    return group;
  });
  const initial = variants.map((v) => v.visible);
  let prepared = false;
  const renderer = { render: () => {
    assert.equal(variants.filter((v) => v.visible).length, 1);
    prepared = true;
  } };
  const rendered: string[] = [];
  const camera = new PerspectiveCamera();
  await preparePlanetSelectVisuals(scene, camera, renderer, async () => {
    assert.equal(prepared, true);
    const visible = variants.filter((v) => v.visible);
    assert.equal(visible.length, 1);
    rendered.push(visible[0].name);
    await Promise.resolve();
    assert.deepEqual(variants.map((v) => v.visible), initial, 'Preparation must restore the live variant before yielding');
  });
  assert.deepEqual(rendered, [...variants.map((v) => v.name), 'planet-select-ember']);
  assert.deepEqual(variants.map((v) => v.visible), initial);
  // 선택한 행성을 먼저 준비하고, 준비된 행성은 건너뛰며, 행성마다 완료를 알린다
  const preparedOrder: number[] = [];
  const priorityRendered: string[] = [];
  await preparePlanetSelectVisuals(scene, camera, renderer, async () => {
    priorityRendered.push(variants.filter((v) => v.visible)[0].name);
  }, () => false, {
    firstIndex: 2,
    isPrepared: (index) => index === 1,
    onPrepared: async (index) => { preparedOrder.push(index); await Promise.resolve(); },
  });
  assert.deepEqual(preparedOrder, [2, 0], 'The selected planet is prepared first and prepared planets are skipped');
  assert.deepEqual(priorityRendered, ['planet-select-violet', 'landing-planet-content', 'planet-select-ember']);
  assert.deepEqual(variants.map((v) => v.visible), initial);
  // 준비되지 않은 행성으로의 전환은 준비가 끝날 때 적용되고, 다른 선택으로 바꾸면 예약이 바뀐다
  const selection = useEntryUiStore.getState();
  selection.resetResources();
  selection.markPreviewPrepared(0);
  selection.requestPlanetIndex(0);
  assert.equal(useEntryUiStore.getState().selectedPlanetIndex, 0);
  selection.requestPlanetIndex(1);
  assert.equal(useEntryUiStore.getState().selectedPlanetIndex, 0, 'An unprepared planet must not be shown yet');
  assert.equal(useEntryUiStore.getState().pendingPlanetIndex, 1);
  selection.requestPlanetIndex(2);
  selection.markPreviewPrepared(1);
  assert.equal(useEntryUiStore.getState().selectedPlanetIndex, 0, 'A replaced request must not be applied');
  selection.markPreviewPrepared(2);
  assert.equal(useEntryUiStore.getState().selectedPlanetIndex, 2);
  assert.equal(useEntryUiStore.getState().pendingPlanetIndex, null);
  selection.requestPlanetIndex(0);
  assert.equal(useEntryUiStore.getState().selectedPlanetIndex, 0);
  selection.resetResources();
  assert.deepEqual(useEntryUiStore.getState().preparedPreviews, []);
  await assert.rejects(preparePlanetSelectVisuals(scene, camera, renderer, async () => {
    throw new Error('GPU rendering failed');
  }), /GPU rendering failed/);
  assert.deepEqual(variants.map((v) => v.visible), initial);
  await preparePlanetSelectVisuals(scene, camera, renderer, async () => {
    assert.fail('Cancelled preparation must not render');
  }, () => true);
  assert.deepEqual(variants.map((v) => v.visible), initial);
  const entry = useEntryUiStore.getState();
  entry.resetResources();
  entry.setPreviewReady(true);
  assert.equal(useEntryUiStore.getState().previewReady, true);
  assert.equal(useEntryUiStore.getState().resourcesReady, false, 'Visual readiness must not imply landing readiness');
  let released = false;
  const landing = waitForLandingResources(new AbortController().signal).then(() => { released = true; });
  await Promise.resolve();
  assert.equal(released, false, 'Preview readiness cannot release a landing transition');
  entry.setResourcesReady(true);
  await Promise.resolve();
  assert.equal(released, false, 'The landing camera must be ready before launch');
  useSpawnStore.getState().setLandingCamera({
    position: [0, 510, 10], lookAt: [0, 500, 0], up: [0, 1, 0],
  });
  await landing;
  assert.equal(released, true);
  entry.resetResources();
  useSpawnStore.getState().setLandingCamera(null);
  const controller = new AbortController();
  const cancelled = assert.rejects(waitForLandingResources(controller.signal), /cancelled/);
  controller.abort();
  await cancelled;
  await assert.rejects(waitForLandingResources(new AbortController().signal, 5), /timed out/);
  assert.equal(useEntryUiStore.getState().resourcesReady, false);
  assert.equal(useEntryUiStore.getState().previewReady, false);
  console.log('PASS: all preview variants rendered, priority and deferred planet switches, GPU failure and cancellation restored, independent landing readiness');
}
void main();

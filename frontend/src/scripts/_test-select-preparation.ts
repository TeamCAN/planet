import assert from 'node:assert/strict';
import { Group, PerspectiveCamera, Scene } from 'three';
import { preparePlanetSelectVisuals } from '../features/graphic/gpuPreparation/planetSelectPreparation';
import { useEntryUiStore } from '../scenes/stores/useEntryUiStore';
import { waitForLandingResources } from '../scenes/entry/landingReadiness';

async function main() {
  globalThis.requestAnimationFrame = ((callback: FrameRequestCallback) => setTimeout(() => callback(performance.now()), 0)) as unknown as typeof requestAnimationFrame;
  const scene = new Scene();
  const variants = ['landing-planet-content', 'planet-select-ember', 'planet-select-violet'].map((name, index) => {
    const group = new Group();
    group.name = name;
    group.visible = index === 1;
    scene.add(group);
    return group;
  });
  const initial = variants.map((v) => v.visible);
  let compiled = false;
  const renderer = { compileAsync: async () => {
    assert.equal(variants.filter((v) => v.visible).length, 1);
    compiled = true;
  } };
  const rendered: string[] = [];
  const camera = new PerspectiveCamera();
  await preparePlanetSelectVisuals(scene, camera, renderer, async () => {
    assert.equal(compiled, true);
    const visible = variants.filter((v) => v.visible);
    assert.equal(visible.length, 1);
    rendered.push(visible[0].name);
  });
  assert.deepEqual(rendered, [...variants.map((v) => v.name), 'planet-select-ember']);
  assert.deepEqual(variants.map((v) => v.visible), initial);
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
  entry.beginPreviewPreparation();
  entry.setPreviewReady(true);
  assert.equal(useEntryUiStore.getState().previewReady, true);
  assert.equal(useEntryUiStore.getState().resourcesReady, false, 'Visual readiness must not imply landing readiness');
  let released = false;
  const landing = waitForLandingResources(new AbortController().signal).then(() => { released = true; });
  await Promise.resolve();
  assert.equal(released, false, 'Preview readiness cannot release a landing transition');
  entry.setResourcesReady(true);
  await landing;
  assert.equal(released, true);
  entry.resetResources();
  const controller = new AbortController();
  const cancelled = assert.rejects(waitForLandingResources(controller.signal), /cancelled/);
  controller.abort();
  await cancelled;
  assert.equal(useEntryUiStore.getState().previewReady, false);
  console.log('PASS: all preview variants compiled/rendered, GPU failure and cancellation restored, independent landing readiness');
}
void main();

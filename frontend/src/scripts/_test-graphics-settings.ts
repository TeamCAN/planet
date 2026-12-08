import assert from 'node:assert/strict';
import { DirectionalLight, PerspectiveCamera, WebGPUCoordinateSystem } from 'three/webgpu';
import type { LightShadow } from 'three/webgpu';
import { PCFSoftShadowFilter } from 'three/tsl';
import { GRAPHICS_PRESET_IDS, GRAPHICS_SNAPSHOTS, cloneGraphics, graphicsEqual } from '@/features/graphic/settings/snapshots';
import { validateGraphicsSettings, parseGraphicsSnapshots } from '@/features/graphic/settings/validateGraphicsSettings';
import { resolveGraphicsSettings, resizeEffectiveGraphics } from '@/features/graphic/settings/resolveGraphicsSettings';
import { createGraphicsSettingsStore } from '@/features/graphic/settings/useGraphicsSettingsStore';
import { loadGraphicsPreset, saveGraphicsPreset } from '@/features/graphic/settings/graphicsPresetStorage';
import { loadGraphicsSnapshots, saveGraphicsSnapshots, serializeGraphicsSnapshots } from '@/features/graphic/settings/graphicsSnapshotStorage';
import { GraphicsCSMShadowNode } from '@/features/shadow/GraphicsCSMShadowNode';
import type { GraphicsEnvironment } from '@/features/graphic/settings/types';

const environment: GraphicsEnvironment = {
  backend: 'webgpu', deviceDpr: 2, maxTextureSize: 8192,
  width: 1920, height: 1080, postprocessingDisabled: false, scope: 'game',
};

for (const id of GRAPHICS_PRESET_IDS) {
  validateGraphicsSettings(GRAPHICS_SNAPSHOTS[id].values);
  assert.ok(Object.isFrozen(GRAPHICS_SNAPSHOTS[id].values.shadows.mapSizes));
}
const badValues = [
  { ...cloneGraphics(GRAPHICS_SNAPSHOTS.high.values), unknown: true },
  { ...cloneGraphics(GRAPHICS_SNAPSHOTS.high.values), resolution: { renderScale: NaN, maxDpr: 2 } },
  { ...cloneGraphics(GRAPHICS_SNAPSHOTS.high.values), resolution: { renderScale: 1, maxDpr: 4 } },
  { ...cloneGraphics(GRAPHICS_SNAPSHOTS.high.values), particles: { density: 0.1 } },
  { ...cloneGraphics(GRAPHICS_SNAPSHOTS.high.values), shadows: { ...GRAPHICS_SNAPSHOTS.high.values.shadows, mapSizes: [1024] } },
  { ...cloneGraphics(GRAPHICS_SNAPSHOTS.high.values), water: { depthEnabled: 'false', depthScale: 1 } },
];
for (const value of badValues) assert.throws(() => validateGraphicsSettings(value));

const high = resolveGraphicsSettings(GRAPHICS_SNAPSHOTS.high.values, environment);
assert.equal(high.dpr, 2);
assert.equal(high.values.particles.density, 1);
assert.equal(resolveGraphicsSettings(GRAPHICS_SNAPSHOTS.low.values, environment).values.particles.density, 0.4);
assert.deepEqual(high.waterSize, [1920, 1080]);
assert.equal(resolveGraphicsSettings(GRAPHICS_SNAPSHOTS.low.values, environment).dpr, 0.75);
assert.equal(resolveGraphicsSettings(GRAPHICS_SNAPSHOTS.medium.values, environment).dpr, 1.5);
assert.equal(resolveGraphicsSettings(GRAPHICS_SNAPSHOTS.high.values, { ...environment, deviceDpr: 1 }).dpr, 1);
assert.deepEqual(resolveGraphicsSettings(GRAPHICS_SNAPSHOTS.medium.values, environment).waterSize, [960, 540]);
const fallback = resolveGraphicsSettings(GRAPHICS_SNAPSHOTS.high.values, {
  ...environment, backend: 'webgl2', maxTextureSize: 1024, postprocessingDisabled: true,
});
assert.equal(fallback.values.shadows.cascades, 1);
assert.deepEqual(fallback.values.shadows.mapSizes, [1024, 1024, 1024]);
assert.equal(fallback.values.water.depthEnabled, false);
assert.equal(fallback.values.postprocessing.enabled, false);
assert.equal(fallback.shadowRange, 'fallbackHalfSize');
assert.equal(GRAPHICS_SNAPSHOTS.high.values.water.depthEnabled, true);
assert.deepEqual(resolveGraphicsSettings(GRAPHICS_SNAPSHOTS.high.values, { ...environment, maxTextureSize: 512 }).waterSize, [512, 288]);

const resizeBase = resolveGraphicsSettings(GRAPHICS_SNAPSHOTS.high.values, { ...environment, width: 1, height: 1 });
for (const [width, height] of [[1280, 720], [720, 1280], [16000, 9000]]) {
  const resized = resizeEffectiveGraphics(resizeBase, width, height, 8192);
  assert.strictEqual(resized.values, resizeBase.values, 'Resizing must preserve shader and shadow settings identity');
  assert.deepEqual(resized, resolveGraphicsSettings(GRAPHICS_SNAPSHOTS.high.values, { ...environment, width, height }));
}
assert.deepEqual(resizeBase.waterSize, [1, 1], 'Viewport calculations must not mutate the base settings');

const store = createGraphicsSettingsStore();
const state = store.getState;
const releaseGame = state().registerRuntime('game');
const releaseMenu = state().registerRuntime('menu');
state().reportRuntime('game', 0, high);
assert.equal(state().applied, null);
state().reportRuntime('menu', 0, high);
assert.equal(state().status, 'applied');
state().editDraft({
  particles: { density: 0.8 },
  shadows: { mapSizes: [512, 512, 512] },
  postprocessing: { dofEnabled: false },
});
assert.equal(state().draft.particles.density, 0.8);
assert.equal(state().requested.shadows.mapSizes[0], 4096);
assert.equal(state().snapshots.high.values.shadows.mapSizes[0], 4096);
assert.throws(() => state().saveSlot());
state().selectPreset('low');
assert.ok(graphicsEqual(state().draft, GRAPHICS_SNAPSHOTS.low.values));
state().applyDraft();
const obsoleteRevision = state().revision;
state().selectPreset('medium');
state().applyDraft();
state().reportRuntime('game', obsoleteRevision, fallback);
assert.equal(state().applied?.preset, 'high');
assert.equal(state().status, 'preparing');
const medium = resolveGraphicsSettings(state().requested, environment);
state().reportRuntime('game', state().revision, medium);
releaseMenu();
assert.equal(state().applied?.preset, 'medium');
assert.equal(state().previousApplied?.preset, 'high');
state().saveSlot();
state().undo();
state().reportRuntime('game', state().revision, high);
assert.equal(state().applied?.preset, 'high');
assert.equal(state().previousApplied?.preset, 'medium');

state().selectPreset('low');
state().applyDraft();
const failedRevision = state().revision;
state().failApply(failedRevision, new Error('GPU test error'));
assert.equal(state().status, 'recovering');
assert.ok(graphicsEqual(state().requested, GRAPHICS_SNAPSHOTS.high.values));
assert.ok(graphicsEqual(state().draft, GRAPHICS_SNAPSHOTS.low.values));
state().reportRuntime('game', failedRevision, fallback);
assert.equal(state().status, 'recovering');
state().reportRuntime('game', state().revision, high);
assert.equal(state().status, 'error');
assert.equal(state().applied?.preset, 'high');
state().applyDraft();
state().reportRuntime('game', state().revision, resolveGraphicsSettings(state().requested, environment));
assert.equal(state().status, 'applied');
state().editDraft({ water: { depthScale: 0.25 } });
state().applyDraft();
state().reportRuntime('game', state().revision, resolveGraphicsSettings(state().requested, environment));
state().saveSlot();
assert.equal(state().snapshots.low.values.water.depthScale, 0.25);
assert.equal(GRAPHICS_SNAPSHOTS.low.values.water.depthScale, 0.5);
state().restoreSlot();
assert.equal(state().draft.water.depthScale, 0.5);
assert.equal(state().applied?.values.water.depthScale, 0.25);
releaseGame();

const restoredStore = createGraphicsSettingsStore('medium');
assert.equal(restoredStore.getState().selectedPreset, 'medium');
assert.equal(restoredStore.getState().requestedPreset, 'medium');
assert.ok(graphicsEqual(restoredStore.getState().draft, GRAPHICS_SNAPSHOTS.medium.values));

const json = serializeGraphicsSnapshots(state().snapshots);
assert.deepEqual(parseGraphicsSnapshots(json), state().snapshots);
const legacySnapshots = structuredClone(GRAPHICS_SNAPSHOTS) as unknown as Record<string, { values: Record<string, unknown> }>;
for (const snapshot of Object.values(legacySnapshots)) delete snapshot.values.particles;
const migratedSnapshots = parseGraphicsSnapshots(JSON.stringify({ schemaVersion: 1, snapshots: legacySnapshots }));
assert.deepEqual(
  GRAPHICS_PRESET_IDS.map((id) => migratedSnapshots[id].values.particles.density),
  [0.4, 0.7, 1],
);
assert.throws(() => parseGraphicsSnapshots(json.replace('"schemaVersion": 1', '"schemaVersion": 99')));
assert.throws(() => parseGraphicsSnapshots('{"schemaVersion":1,"snapshots":{}}'));
const memory = new Map<string, string>();
const storage = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => { memory.set(key, value); },
};
saveGraphicsSnapshots(storage, state().snapshots);
assert.deepEqual(loadGraphicsSnapshots(storage).snapshots, state().snapshots);
storage.getItem = () => '{broken';
assert.match(loadGraphicsSnapshots(storage).message, /기본값/);
storage.setItem = () => { throw new Error('quota'); };
assert.match(saveGraphicsSnapshots(storage, state().snapshots), /메모리/);

storage.getItem = (key) => memory.get(key) ?? null;
storage.setItem = (key, value) => { memory.set(key, value); };
saveGraphicsPreset(storage, 'low');
assert.equal(loadGraphicsPreset(storage), 'low');
storage.getItem = () => 'invalid';
assert.equal(loadGraphicsPreset(storage), 'high');
storage.getItem = () => { throw new Error('blocked'); };
assert.equal(loadGraphicsPreset(storage), 'high');
storage.setItem = () => { throw new Error('quota'); };
assert.doesNotThrow(() => saveGraphicsPreset(storage, 'medium'));

// 첫 초기화의 map 크기와 미부착 cascade 해제 회귀 검사
const light = new DirectionalLight();
light.shadow.bias = -0.0001;
light.shadow.normalBias = 0.01;
const csm = new GraphicsCSMShadowNode(light, GRAPHICS_SNAPSHOTS.high.values.shadows);
assert.equal(csm.fade, false);
csm.updateFrustums();
assert.equal(csm.camera, null);
const initialize = csm as unknown as { _init: (builder: object) => void };
initialize._init({ camera: new PerspectiveCamera(60, 1, 0.1, 1000), renderer: { coordinateSystem: WebGPUCoordinateSystem } });
assert.deepEqual(csm.lights.map((cascade) => cascade.shadow?.mapSize.x), [4096, 2048, 2048]);
assert.ok(csm.lights.every((cascade, index) =>
  Math.abs((cascade.shadow?.bias ?? 0) - light.shadow.bias * (index + 1)) < Number.EPSILON));
assert.ok(csm.lights.every((cascade) => (cascade.shadow?.normalBias ?? 0) >= light.shadow.normalBias));
assert.ok(csm.lights.every((cascade) =>
  (cascade.shadow as LightShadow & { filterNode?: typeof PCFSoftShadowFilter }).filterNode === PCFSoftShadowFilter));
csm.dispose();
csm.dispose();
assert.equal(csm.lights.length, 0);

console.log('Graphics settings: snapshots, validation, resolver, apply/rollback, storage, CSM lifecycle passed');

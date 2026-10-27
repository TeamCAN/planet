import assert from 'node:assert/strict';
import { appearanceScale, cyclePreset, DEFAULT_APPEARANCE, EYE_PRESETS, HAT_PRESETS, normalizeAppearance } from '../features/player/customization';
import { useRemotePlayerStore } from '../features/player/stores/useRemotePlayerStore';

assert.deepEqual(normalizeAppearance(), DEFAULT_APPEARANCE);
assert.equal(HAT_PRESETS.length, 11);
assert.equal(EYE_PRESETS.length, 10);
assert.equal(cyclePreset(HAT_PRESETS, 'none', -1), 'viking');
assert.equal(cyclePreset(HAT_PRESETS, 'viking', 1), 'none');
assert.equal(cyclePreset(EYE_PRESETS, 'classic', -1), 'robot');
assert.equal(cyclePreset(EYE_PRESETS, 'robot', 1), 'classic');
for (const hat of HAT_PRESETS) assert.equal(normalizeAppearance({ hat }).hat, hat);
for (const eyes of EYE_PRESETS) assert.equal(normalizeAppearance({ eyes }).eyes, eyes);
assert.equal(normalizeAppearance({ height: NaN }).height, 1);
assert.equal(normalizeAppearance({ height: -10 }).height, 0.8);
assert.equal(normalizeAppearance({ height: 10 }).height, 1.2);
assert.deepEqual(normalizeAppearance(JSON.parse('{"hat":"invalid","eyes":"invalid","height":"large"}')), DEFAULT_APPEARANCE);
for (const height of [0.8, 1, 1.2]) {
  const [x, y, z] = appearanceScale(height);
  assert.ok(Math.abs(x * y * z - 1) < 1e-12, 'Body volume must be preserved');
}
const transform = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, appearance: DEFAULT_APPEARANCE };
const store = useRemotePlayerStore.getState();
store.updateRemotePlayer('appearance-test', transform);
store.updateRemotePlayer('appearance-test', { ...transform, appearance: { ...DEFAULT_APPEARANCE, hat: 'cap' } });
assert.equal(useRemotePlayerStore.getState().remotePlayers['appearance-test'].appearance?.hat, 'cap');
store.removeRemotePlayer('appearance-test');
console.log('Character appearance bounds, volume, invalid presets and remote updates passed.');

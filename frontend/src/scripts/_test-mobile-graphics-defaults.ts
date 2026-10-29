import assert from 'node:assert/strict';
import { createDefaultSettings } from '@/features/accounts/settings/constants';
import { createGraphicsSettingsStore } from '@/features/graphic/settings/useGraphicsSettingsStore';
import { loadGraphicsPreset } from '@/features/graphic/settings/graphicsPresetStorage';
import { GRAPHICS_SNAPSHOTS } from '@/features/graphic/settings/snapshots';

const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
try {
  for (const [userAgent, maxTouchPoints, expected] of [
    ['Mozilla/5.0 (iPhone) Mobile', 5, 'low'],
    ['Mozilla/5.0 (Linux; Android 14)', 5, 'low'],
    ['Mozilla/5.0 (Macintosh)', 5, 'low'],
    ['Mozilla/5.0 (Windows NT 10.0)', 0, 'high'],
  ] as const) {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent, maxTouchPoints } });
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { matchMedia: () => ({ matches: false }) } });
    const defaults = createDefaultSettings();
    assert.equal(defaults.graphics.preset, expected);
    assert.deepEqual(defaults.graphics.values, GRAPHICS_SNAPSHOTS[expected].values);
    assert.equal(createGraphicsSettingsStore().getState().requestedPreset, expected);
    const failingStore = createGraphicsSettingsStore();
    failingStore.getState().failApply(0, new Error('renderer failed'));
    assert.equal(failingStore.getState().requestedPreset, expected);
    assert.equal(loadGraphicsPreset({ getItem: () => null, setItem: () => {} }), expected);
    assert.equal(loadGraphicsPreset({ getItem: () => 'invalid', setItem: () => {} }), expected);
    assert.equal(loadGraphicsPreset({ getItem: () => { throw new Error('blocked'); }, setItem: () => {} }), expected);
    for (const saved of ['low', 'medium', 'high'] as const) {
      assert.equal(loadGraphicsPreset({ getItem: () => saved, setItem: () => {} }), saved);
      const store = createGraphicsSettingsStore();
      store.getState().hydratePreferences({ preset: saved, values: GRAPHICS_SNAPSHOTS[saved].values }, true);
      assert.equal(store.getState().requestedPreset, saved);
    }
  }
} finally {
  if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
  else Reflect.deleteProperty(globalThis, 'navigator');
  if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
  else Reflect.deleteProperty(globalThis, 'window');
}
console.log('Mobile graphics defaults tests passed');

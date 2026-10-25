import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import EscapeMenu from '../features/ui/components/EscapeMenu';
import { useSettingsStore } from '../features/accounts/settings/stores/useSettingsStore';
import { createDefaultRearViewSettings } from '../features/accounts/settings/constants';
import { mountSettingsSync } from '../features/accounts/settings/services/settingsSyncRuntime';
import { browserSettingsStorage, cacheKey, loadSettingsCache } from '../features/accounts/settings/storage/settingsCache';
import { getRearViewRect } from '../features/camera/rearView/rearViewLayout';
import { useSceneStore } from '../scenes/stores/useSceneStore';
import { useLoadingStore } from '../features/ui/stores/useLoadingStore';
import { usePlayerDeathStore } from '../features/player/death/stores/usePlayerDeathStore';
import { useProgressionStore } from '../features/progression/useProgressionStore';

let cleanup: (() => void) | null = null;
const frames = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
function assert(condition: boolean, message: string) { if (!condition) throw new Error(message); }
function control<T extends HTMLElement>(name: string): T {
  const element = document.querySelector(`[aria-label="${name}"]`);
  assert(!!element, `Control missing: ${name}`); return element as T;
}
function setValue(element: HTMLInputElement | HTMLSelectElement, value: string) {
  const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}

export async function verifyRearViewSettingsViewport() {
  await frames();
  const preview = document.querySelector('.rear-view-preview')!.getBoundingClientRect();
  const mirror = document.querySelector('.rear-view-preview__mirror')?.getBoundingClientRect();
  const settings = useSettingsStore.getState().settings.hud.rearView;
  if (settings.enabled && mirror) {
    const rect = getRearViewRect(window.innerWidth, window.innerHeight, 1, settings);
    assert(Math.abs((mirror.left - preview.left) / preview.width - rect.left / window.innerWidth) < 0.005, 'preview horizontal layout differs from renderer');
    assert(Math.abs((mirror.top - preview.top) / preview.height - rect.top / window.innerHeight) < 0.005, 'preview vertical layout differs from renderer');
    assert(mirror.left >= preview.left && mirror.right <= preview.right + 1 && mirror.bottom <= preview.bottom + 1, 'preview leaves the viewport');
  }
  const panel = document.querySelector('.escape-menu__body')!;
  assert(panel.scrollWidth <= panel.clientWidth + 1, 'settings overflow horizontally');
  return { width: window.innerWidth, height: window.innerHeight, previewMatches: true, noHorizontalOverflow: true };
}

export async function testRearViewSettingsBrowser() {
  cleanupRearViewSettingsBrowser();
  const storage = browserSettingsStorage()!;
  const saved = storage.getItem(cacheKey(null)); storage.removeItem(cacheKey(null));
  const stopSync = mountSettingsSync();
  useSettingsStore.getState().updateSettings({ audio: { musicVolume: 0.37 }, controls: { invertY: true } });
  useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
  useLoadingStore.setState({ isTransitionComplete: true, playerSpawnStatus: 'ready', isPlayerPhysicsFrozen: false });
  usePlayerDeathStore.setState({ status: 'alive', respawnPending: false });
  useProgressionStore.setState({ open: false });
  const host = document.createElement('div'); document.body.replaceChildren(host);
  const root = createRoot(host);
  cleanup = () => {
    root.unmount(); stopSync(); host.remove();
    if (saved === null) storage.removeItem(cacheKey(null)); else storage.setItem(cacheKey(null), saved);
  };
  try {
    root.render(createElement(EscapeMenu)); await frames(); await frames();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await frames();
    const tab = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(element => element.textContent?.includes('백미러'));
    assert(!!tab, 'rear view settings tab missing'); tab!.click(); await frames();
    assert(tab!.getAttribute('aria-selected') === 'true', 'rear view tab not selected');
    setValue(control<HTMLSelectElement>('백미러 위치'), 'top-right');
    setValue(control<HTMLSelectElement>('백미러 크기'), 'large');
    setValue(control<HTMLInputElement>('백미러 가로 보정'), '-10');
    setValue(control<HTMLInputElement>('백미러 위쪽 여백'), '20'); await frames();
    const settings = useSettingsStore.getState().settings.hud.rearView;
    assert(settings.position === 'top-right' && settings.size === 'large' && settings.horizontalOffset === -0.1 && settings.topMargin === 0.2,
      'settings controls did not update the live store');
    await verifyRearViewSettingsViewport();
    control<HTMLInputElement>('백미러 표시').click(); await frames();
    assert(!useSettingsStore.getState().settings.hud.rearView.enabled && !document.querySelector('.rear-view-preview__mirror'), 'disabled preview must hide the mirror');
    control<HTMLInputElement>('백미러 표시').click(); await frames();
    assert(!!document.querySelector('.rear-view-preview__mirror'), 'enabled preview must restore the mirror');
    const reset = [...document.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === '백미러 기본값 복원');
    assert(!!reset, 'reset button missing'); reset!.click(); await frames();
    assert(JSON.stringify(useSettingsStore.getState().settings.hud.rearView) === JSON.stringify(createDefaultRearViewSettings()), 'reset must restore mirror defaults');
    assert(useSettingsStore.getState().settings.audio.musicVolume === 0.37 && useSettingsStore.getState().settings.controls.invertY,
      'mirror reset must preserve unrelated settings');
    setValue(control<HTMLSelectElement>('백미러 위치'), 'top-right');
    setValue(control<HTMLSelectElement>('백미러 크기'), 'large'); await frames();
    const cache = loadSettingsCache(storage, null);
    assert(cache?.pending.hud?.rearView?.position === 'top-right' && cache.pending.hud.rearView.size === 'large', 'UI edits were not persisted');
    await verifyRearViewSettingsViewport();
    return { passed: ['settings tab', 'position and size', 'offset sliders', 'live preview', 'toggle', 'scoped reset', 'guest persistence'] };
  } catch (error) { cleanupRearViewSettingsBrowser(); throw error; }
}

export function cleanupRearViewSettingsBrowser() { cleanup?.(); cleanup = null; }

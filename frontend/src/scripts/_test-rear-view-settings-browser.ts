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
function click(text: string) {
  const button = [...document.querySelectorAll<HTMLButtonElement>('button')].find(element => element.textContent === text);
  assert(!!button, `Button missing: ${text}`); button!.click();
}
async function editLayout(save: boolean) {
  click('배치 편집'); await frames();
  const mirror = control<HTMLButtonElement>('백미러 이동');
  const before = mirror.getBoundingClientRect();
  // Synthetic pointers have no native active-pointer registration.
  mirror.setPointerCapture = () => {};
  const pointer = (type: string, x: number, y: number) => mirror.dispatchEvent(new PointerEvent(type, {
    pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, bubbles: true,
  }));
  pointer('pointerdown', before.left + before.width / 2, before.top + before.height / 2);
  pointer('pointermove', window.innerWidth * .6, window.innerHeight * .5); await frames();
  pointer('pointerup', window.innerWidth * .6, window.innerHeight * .5);
  const moved = mirror.getBoundingClientRect();
  assert(Math.abs(moved.top + moved.height / 2 - window.innerHeight * .5) < 1, 'drag did not move mirror vertically');
  setValue(control<HTMLSelectElement>('편집 백미러 크기'), 'large'); await frames();
  mirror.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); await frames();
  const resized = mirror.getBoundingClientRect();
  assert(resized.left >= 12 && resized.right <= window.innerWidth - 11, 'editor mirror leaves safe bounds');
  click(save ? '저장' : '취소'); await frames();
  assert(!document.querySelector('[aria-label="백미러 배치 편집"]'), 'editor did not close');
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
    assert(![...document.querySelectorAll('[aria-label="설정 탭"] [role="tab"]')].some(element => element.textContent?.includes('백미러')), 'rear view must not be a root settings tab');
    const screen = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(element => element.textContent?.includes('화면'));
    assert(!!screen, 'screen settings missing'); screen!.click(); await frames();
    click('백미러'); await frames();
    const initial = JSON.stringify(useSettingsStore.getState().settings.hud.rearView);
    await editLayout(false);
    assert(JSON.stringify(useSettingsStore.getState().settings.hud.rearView) === initial, 'cancel must discard draft');
    await editLayout(true);
    const settings = useSettingsStore.getState().settings.hud.rearView;
    assert(settings.customPosition !== undefined && settings.customPosition !== null && settings.customPosition.y > .5 && settings.size === 'large', 'saved layout missing');
    await verifyRearViewSettingsViewport();
    control<HTMLInputElement>('백미러 표시').click(); await frames();
    assert(!useSettingsStore.getState().settings.hud.rearView.enabled && !document.querySelector('.rear-view-preview__mirror'), 'disabled preview must hide the mirror');
    control<HTMLInputElement>('백미러 표시').click(); await frames();
    assert(!!document.querySelector('.rear-view-preview__mirror'), 'enabled preview must restore the mirror');
    const reset = [...document.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === '백미러 기본값 복원');
    assert(!!reset, 'reset button missing'); reset!.click(); await frames();
    assert(JSON.stringify(useSettingsStore.getState().settings.hud.rearView) === JSON.stringify({ ...createDefaultRearViewSettings(), customPosition: null }), 'reset must restore mirror defaults');
    assert(useSettingsStore.getState().settings.audio.musicVolume === 0.37 && useSettingsStore.getState().settings.controls.invertY,
      'mirror reset must preserve unrelated settings');
    await editLayout(true);
    const cache = loadSettingsCache(storage, null);
    assert(!!cache?.pending.hud?.rearView?.customPosition && cache.pending.hud.rearView.size === 'large', 'UI edits were not persisted');
    await verifyRearViewSettingsViewport();
    return { passed: ['screen submenu', 'touch drag and size', 'keyboard movement', 'cancel discards draft', 'save commits draft', 'live preview', 'toggle', 'scoped reset', 'guest persistence'] };
  } catch (error) { cleanupRearViewSettingsBrowser(); throw error; }
}

export function cleanupRearViewSettingsBrowser() { cleanup?.(); cleanup = null; }

export async function openRearViewEditorPreview() {
  click('배치 편집'); await frames();
  const rect = control<HTMLElement>('백미러 이동').getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}
export async function verifyRearViewEditorPreview() {
  await frames();
  const rect = control<HTMLElement>('백미러 이동').getBoundingClientRect();
  assert(Math.abs(rect.top + rect.height / 2 - window.innerHeight * .4) < 1, 'native pointer drag failed');
  const toolbar = document.querySelector('.rear-view-layout-editor__toolbar')!.getBoundingClientRect();
  assert(toolbar.left >= 0 && toolbar.right <= window.innerWidth && toolbar.bottom <= window.innerHeight, 'editor toolbar overflows viewport');
}
export async function closeRearViewEditorPreview() { click('취소'); await frames(); }

import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import EscapeMenu from '../features/ui/components/EscapeMenu';
import { useSceneStore } from '../scenes/stores/useSceneStore';
import { useLoadingStore } from '../features/ui/stores/useLoadingStore';
import { usePlayerDeathStore } from '../features/player/death/stores/usePlayerDeathStore';
import { useProgressionStore } from '../features/progression/useProgressionStore';
import { registerCameraCanvas } from '../features/camera/activeCameraCanvas';
import { activateModalFocus } from '../features/ui/modalFocus';

let root: Root;
let opener: HTMLButtonElement;
let background: HTMLButtonElement;
let canvas: HTMLCanvasElement;
let unregisterCanvas: () => void;
const frames = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
const assert = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };
function dialog() {
  return [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)!;
}
function buttons() {
  return [...dialog().querySelectorAll<HTMLElement>('button, input, select, [tabindex]')]
    .filter(element => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length);
}
async function clickText(text: string) {
  const button = [...dialog().querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.trim() === text);
  assert(button, `Missing button: ${text}`);
  button!.focus(); button!.click(); await frames();
  return button!;
}

export async function setupModalFocusTest() {
  document.body.replaceChildren();
  background = document.createElement('button'); background.textContent = 'Background action';
  canvas = document.createElement('canvas');
  const host = document.createElement('div'); document.body.append(background, canvas, host);
  unregisterCanvas = registerCameraCanvas(canvas);
  useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
  useLoadingStore.setState({ isTransitionComplete: true, playerSpawnStatus: 'ready' });
  usePlayerDeathStore.setState({ status: 'alive' });
  useProgressionStore.setState({ open: false });
  root = createRoot(host); root.render(createElement(EscapeMenu)); await frames(); await frames();
  background.focus();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await frames();
  assert(document.activeElement?.matches('[role="tab"][aria-selected="true"]'), `Menu opening must focus selected tab: ${document.activeElement?.outerHTML.slice(0, 300)}; dialogs=${document.querySelectorAll('[role="dialog"]').length}; visibility=${document.visibilityState}`);
  background.focus();
  assert(dialog().contains(document.activeElement), 'Background focus must be redirected');

  const empty = document.createElement('div'); empty.tabIndex = -1;
  const hidden = document.createElement('button'); hidden.hidden = true;
  const disabled = document.createElement('button'); disabled.disabled = true;
  empty.append(hidden, disabled); document.body.append(empty);
  const stopEmpty = activateModalFocus(empty);
  assert(document.activeElement === empty, 'Empty modal must focus container, skipping hidden/disabled controls');
  stopEmpty(); empty.remove();
  assert(dialog().contains(document.activeElement), 'Empty child cleanup restores parent focus');

  const requestPointerLock = canvas.requestPointerLock;
  let lockRequests = 0;
  canvas.requestPointerLock = () => { lockRequests++; return Promise.resolve(); };
  try {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true }));
    await frames();
    assert(!document.querySelector('[role="dialog"]'), 'Escape must close settings');
    assert(lockRequests === 0, 'Escape must not request pointer lock');
    assert(!document.pointerLockElement, 'Escape must leave pointer unlocked');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true }));
    await frames();
    assert(document.querySelector('[role="dialog"]'), 'Next Escape must reopen settings');
  } finally {
    canvas.requestPointerLock = requestPointerLock;
  }
}

export function focusBoundary(edge: 'first' | 'last') {
  const items = buttons(); (edge === 'first' ? items[0] : items.at(-1))!.focus();
}
export function assertBoundary(edge: 'first' | 'last') {
  const items = buttons();
  assert(document.activeElement === (edge === 'first' ? items[0] : items.at(-1)), `Native Tab did not wrap to ${edge}`);
}
export async function openFocusEditor(kind: 'rear' | 'mobile') {
  const tab = [...dialog().querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    .find(button => button.textContent?.includes(kind === 'rear' ? '화면' : '조작'))!;
  tab.focus(); tab.click(); await frames();
  if (kind === 'rear') await clickText('백미러');
  opener = await clickText(kind === 'rear' ? '배치 편집' : '위치 편집');
  assert(dialog().getAttribute('aria-label') === (kind === 'rear' ? '백미러 배치 편집' : '모바일 버튼 위치 편집'), 'Child editor missing');
  assert(dialog().contains(document.activeElement), 'Child must own focus');
  background.focus();
  assert(dialog().contains(document.activeElement), 'Parent must not steal child focus');
}
export async function assertFocusEditorClosed() {
  await frames();
  assert(document.querySelectorAll('[role="dialog"]').length === 1, 'ESC must close only child editor');
  assert(document.activeElement === opener, 'Child cleanup must restore its parent opener');
}
export async function finishModalFocusTest() {
  // Touch mode permits closing without asking this test browser for pointer lock.
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Android' });
  dialog().querySelector<HTMLButtonElement>('.escape-menu__close')!.click();
  await frames();
  assert(!document.querySelector('[role="dialog"]'), 'Resume must close menu');
  assert(document.activeElement === canvas, 'Resume must focus active game Canvas');
  root.unmount(); unregisterCanvas();
  background.focus();
  assert(document.activeElement === background, 'Unmount must remove focus redirection');
  return { passed: ['menu initial focus', 'Escape closes settings without pointer lock and can reopen', 'native Tab/Shift+Tab wrap', 'background focus redirect', 'empty/hidden/disabled controls', 'rear/mobile editor focus ownership', 'native child ESC and opener restoration', 'game Canvas focus restoration', 'cleanup'] };
}

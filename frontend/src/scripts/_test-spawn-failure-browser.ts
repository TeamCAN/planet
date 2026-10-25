import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { PlayerSpawnFailureOverlay } from '../features/spawn/PlayerSpawnFailureOverlay';
import { useLoadingStore } from '../features/ui/stores/useLoadingStore';
import { useSpawnStore } from '../features/spawn/stores/useSpawnStore';

const frames = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
function assert(value: unknown, message: string) { if (!value) throw new Error(message); }
export async function testSpawnFailureBrowser() {
  const host = document.createElement('div'); document.body.replaceChildren(host);
  const root = createRoot(host);
  let exits = 0;
  root.render(createElement(PlayerSpawnFailureOverlay, { onExit: async () => {
    if (++exits === 1) throw new Error('temporary disconnect failure');
    useLoadingStore.getState().beginLoadingSession();
  } }));
  await frames(); await frames();
  useLoadingStore.getState().failPlayerSpawn('test preparation failure');
  useLoadingStore.getState().completePlayerSpawn();
  await frames();
  assert(useLoadingStore.getState().playerSpawnStatus === 'failed', 'late ready cannot override failure');
  const dialog = () => document.querySelector('[aria-label="스폰 준비 실패"]');
  assert(dialog()?.textContent?.includes('test preparation failure'), 'failure message must be visible');
  assert(dialog()?.contains(document.activeElement), 'failure UI must own focus');
  const buttons = () => [...dialog()!.querySelectorAll<HTMLButtonElement>('button')];
  const request = useSpawnStore.getState().respawnRequestId;
  buttons()[0].click(); await frames();
  assert(useLoadingStore.getState().playerSpawnStatus === 'resolving', 'retry restarts preparation');
  assert(useLoadingStore.getState().playerSpawnError === null, 'retry clears previous error');
  assert(useSpawnStore.getState().respawnRequestId === request + 1, 'retry must request fresh spawn');
  assert(!dialog(), 'retry closes failure UI');
  useLoadingStore.getState().failPlayerSpawn('retry failed'); await frames();
  buttons()[1].click(); await frames();
  assert(dialog()?.textContent?.includes('이동하지 못했습니다'), 'exit failure must remain retryable');
  assert(!buttons()[1].disabled, 'exit failure re-enables actions');
  buttons()[1].click(); await frames();
  assert(exits === 2 && !dialog(), 'second exit can recover');
  root.unmount(); host.remove();
  return { passed: ['terminal failed state', 'late ready ignored', 'focus and error message', 'fresh spawn retry', 'exit failure and retry'] };
}

import assert from 'node:assert/strict';
import { useSnowballStore } from '../features/snowball/stores/useSnowballStore';
import { snowballSettings } from '../features/snowball/constants';
import { useRemoteSnowballStore } from '../features/snowball/stores/useRemoteSnowballStore';
import { remoteNetworkSnowballs } from '../features/player/remotePlayerRegistry';

const originalNow = Date.now;
let now = 10_000;
Date.now = () => now;
const listeners = new Set<() => void>();
const originalDocument = globalThis.document;
Object.defineProperty(globalThis, 'document', {
  configurable: true,
  value: {
    hidden: true,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  },
});

try {
  const store = useSnowballStore.getState();
  store.startInvulnerability();
  const deadline = useSnowballStore.getState().invulnerableUntil;
  assert.equal(deadline, now + snowballSettings.invulnerabilityDuration * 1000);
  now = deadline - 1;
  store.expireInvulnerability();
  assert.equal(useSnowballStore.getState().invulnerableUntil, deadline);
  now = deadline + 1;
  Object.defineProperty(globalThis.document, 'hidden', { configurable: true, value: false });
  for (const listener of [...listeners]) listener();
  assert.equal(useSnowballStore.getState().invulnerableUntil, 0,
    'returning from background must release visual and collision invulnerability');
  assert.equal(listeners.size, 0);

  const remote = { snowballId: 'ball', ownerPeerId: 'other', radius: 1, isInvulnerable: true };
  useRemoteSnowballStore.getState().updateSnowball(remote);
  remoteNetworkSnowballs.set('other', remote);
  assert.equal(useRemoteSnowballStore.getState().snowballs.other?.isInvulnerable, true);
  now += snowballSettings.invulnerabilityDuration * 1000 + 1;
  for (const listener of [...listeners]) listener();
  assert.equal(useRemoteSnowballStore.getState().snowballs.other?.isInvulnerable, false);
  assert.equal(remoteNetworkSnowballs.get('other')?.isInvulnerable, false);
  useRemoteSnowballStore.getState().updateSnowball(remote);
  assert.equal(useRemoteSnowballStore.getState().snowballs.other?.isInvulnerable, false,
    'a delayed true snapshot must not restart invulnerability');
  useRemoteSnowballStore.getState().updateSnowball({ ...remote, isInvulnerable: false });
  useRemoteSnowballStore.getState().updateSnowball(remote);
  assert.equal(useRemoteSnowballStore.getState().snowballs.other?.isInvulnerable, true,
    'a later hit may start a new interval');
} finally {
  useSnowballStore.getState().resetLocalSnowball();
  useRemoteSnowballStore.getState().removeSnowball('other');
  remoteNetworkSnowballs.delete('other');
  Date.now = originalNow;
  Object.defineProperty(globalThis, 'document', { configurable: true, value: originalDocument });
}

console.log('Local and remote invulnerability deadlines passed.');

import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sound } from '@/features/audio/sound';

const originalFetch = globalThis.fetch;
const originalWarn = console.warn;
let decoded = 0;
let resumed = 0;
const context = {
  state: 'suspended',
  resume: () => { resumed++; return new Promise<void>(() => undefined); },
  decodeAudioData: async () => { decoded++; throw new Error('Unable to decode audio data'); },
} as unknown as AudioContext;
THREE.AudioContext.setContext(context);
sound.setListener({ context } as THREE.AudioListener);
console.warn = () => undefined;
try {
  globalThis.fetch = async () => new Response('<html>app shell</html>', { headers: { 'content-type': 'text/html' } });
  assert.equal(await sound.play('weaponFire'), null);
  assert.equal(decoded, 0);
  globalThis.fetch = async () => new Response(new Uint8Array([1, 2]), { headers: { 'content-type': 'audio/mpeg' } });
  assert.equal(await sound.play('weaponFire'), null);
  assert.equal(decoded, 1);
  assert.equal(await sound.play('weaponFire'), null);
  assert.equal(decoded, 2);
  assert.equal(resumed, 0);
} finally {
  sound.setListener(null);
  globalThis.fetch = originalFetch;
  console.warn = originalWarn;
}
console.log('PASS: missing assets and decode errors settle even when autoplay is suspended; failed loads can retry');

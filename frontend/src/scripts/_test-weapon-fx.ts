import assert from 'node:assert/strict';
import { useWeaponFxStore, FIRE_FX_LIMIT, IMPACT_FX_LIMIT } from '../features/weapon/stores/useWeaponFxStore';
import { HIT_FEEL_DECAL_LIMIT } from '../features/weapon/hitFeelSettings';

const store = useWeaponFxStore;
store.getState().clear();
let notifications = 0;
const unsubscribe = store.subscribe(() => notifications++);
for (let i = 0; i < 1000; i++) store.getState().drainExpired(performance.now());
assert.equal(notifications, 0, 'Idle frames must not notify React subscribers');
const position = { x: 0, y: 0, z: 0 };
for (let i = 0; i < 200; i++) {
  store.getState().addFire({ shotId: String(i), weaponId: 'RIFLE', origin: position,
    direction: { x: 0, y: 0, z: 1 }, firedAt: Date.now() }, false);
  store.getState().addImpact(position);
  store.getState().addDecal(position);
}
assert.equal(store.getState().fires.length, FIRE_FX_LIMIT);
assert.equal(store.getState().impacts.length, IMPACT_FX_LIMIT);
assert.equal(store.getState().decals.length, HIT_FEEL_DECAL_LIMIT);
const before = store.getState();
store.getState().drainExpired(0);
assert.equal(store.getState(), before, 'Animating live effects must preserve store identity');
store.getState().drainExpired(performance.now() + 10000);
assert.equal(store.getState().fires.length + store.getState().impacts.length + store.getState().decals.length, 0);
unsubscribe();
console.log('Weapon FX capacity, expiration, and notification tests passed.');

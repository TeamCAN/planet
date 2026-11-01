import assert from 'node:assert/strict';
import { Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { ViewVisualFilter, registerViewVisualBatch, withViewVisualBatches } from '../features/graphic/viewVisualBatches';
import { applyShadowCasterLayers, SHADOW_ONLY_LAYER, NEAR_SHADOW_ONLY_LAYER } from '../features/shadow/shadowLayers';
import { WATER_DEPTH_EXCLUDED_LAYER, VEGETATION_RENDER_LAYER } from '../features/planet/renderLayers';
import { registerRemoteAvatar, updateRemoteAvatarCulling } from '../features/player/remoteAvatarCulling';
import * as queue from '../features/network/networkEventQueue';
import { processItemServerStateSystem } from '../features/items/systems/processItemServerStateSystem';
import { useItemSpawnStore } from '../features/items/stores/useItemSpawnStore';
import type { ItemServerState } from '../features/network/types';

const main = new PerspectiveCamera(70, 1, .1, 2000);
const rear = new PerspectiveCamera(70, 1, .1, 2000); rear.rotation.y = Math.PI;
const filter = new ViewVisualFilter(); filter.begin(main);
assert(filter.visible(new Vector3(0, 0, -20), 3, 240));
assert(!filter.visible(new Vector3(0, 0, 20), 3, 240));
assert(!filter.visible(new Vector3(0, 0, -250), 3, 240));
assert(filter.visible(new Vector3(0, 0, -241), 3, 240), 'distance guard band includes boundary objects');
filter.begin(rear); assert(filter.visible(new Vector3(0, 0, 20), 3, 240));
main.position.set(0, 510, 0); main.lookAt(0, -500, 0); filter.begin(main);
assert(!filter.visible(new Vector3(0, -500, 0), 3), 'planet core occludes distant drops');

let current = main;
const unregister = registerViewVisualBatch({ renderView: camera => { current = camera as PerspectiveCamera; }, restoreMain: () => { current = main; } });
for (const fail of [false, true]) {
  const run = () => withViewVisualBatches(rear, () => { assert.equal(current, rear); if (fail) throw new Error('render failed'); });
  if (fail) assert.throws(run, /render failed/); else run();
  assert.equal(current, main, 'restore instance data after successful or failed mirror rendering');
}
unregister();
withViewVisualBatches(rear, () => assert.equal(current, main, 'unmounted batches leave no registry entries'));

// Unlike nearby player shadow casters, enemies without shadows can be fully hidden.
main.position.set(0, 0, 0); main.lookAt(0, 0, -1);
const enemy = new Group(); enemy.add(new Mesh()); enemy.position.z = 15;
const state = { visible: true, animationInterval: 0 };
const unregisterEnemy = registerRemoteAvatar(enemy, () => true, state);
updateRemoteAvatarCulling(main);
assert(!enemy.visible && !state.visible && state.animationInterval === Infinity);
enemy.position.z = -15; updateRemoteAvatarCulling(main); assert(enemy.visible && state.visible);
unregisterEnemy();

for (let cascade = 0; cascade < 3; cascade++) {
  applyShadowCasterLayers(main, cascade, 2);
  assert(main.layers.isEnabled(WATER_DEPTH_EXCLUDED_LAYER), 'characters keep all cascade shadows');
  assert.equal(main.layers.isEnabled(SHADOW_ONLY_LAYER), cascade < 2);
  assert.equal(main.layers.isEnabled(VEGETATION_RENDER_LAYER), cascade < 2);
  assert.equal(main.layers.isEnabled(NEAR_SHADOW_ONLY_LAYER), cascade === 0);
}
applyShadowCasterLayers(main, 2);
assert(main.layers.isEnabled(SHADOW_ONLY_LAYER), 'other planets retain their far vegetation shadows');

const payload: ItemServerState[] = ['a', 'b'].map(id => ({ id, itemType: 'DUMMY_DROP', position: { x: 0, y: 501, z: 0 }, up: { x: 0, y: 1, z: 0 }, active: true }));
const apply = (items: ItemServerState[]) => { queue.queueItemServerState(items); processItemServerStateSystem(); assert.equal(queue.pendingItemServerState, null); };
useItemSpawnStore.getState().reset(); apply(payload);
const original = useItemSpawnStore.getState().items;
let notifications = 0; const unsubscribe = useItemSpawnStore.subscribe(() => notifications++);
apply(structuredClone(payload));
assert.equal(useItemSpawnStore.getState().items, original);
assert.equal(notifications, 0, 'identical snapshots neither invalidate caches nor notify subscribers');
const changed = structuredClone(payload); changed[1].position.x = 10; apply(changed);
assert.equal(useItemSpawnStore.getState().items[0], original[0]);
assert.notEqual(useItemSpawnStore.getState().items[1], original[1]);
const moved = useItemSpawnStore.getState().items[1];
apply([changed[1], changed[0]]); assert.equal(useItemSpawnStore.getState().items[0], moved);
apply([{ ...changed[1], active: false }]);
assert.equal(useItemSpawnStore.getState().items.length, 1);
assert.equal(useItemSpawnStore.getState().items[0].active, false);
apply([]); assert.equal(useItemSpawnStore.getState().items.length, 0);
unsubscribe(); queue.resetServerSnapshots(); useItemSpawnStore.getState().reset();
console.log('TPS visual filters, mirror restoration, shadow layers and authoritative item identity reconciliation passed');

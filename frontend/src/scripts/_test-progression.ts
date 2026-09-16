import assert from 'node:assert/strict';
import { createWorld } from 'koota';
import { initialProgression, useProgressionStore } from '../features/progression/useProgressionStore';
import { usePlayerStatsStore } from '../features/player/stores/usePlayerStatsStore';
import { usePlayerDeathStore } from '../features/player/death/stores/usePlayerDeathStore';
import { queuePlayerDamage } from '../features/network/networkEventQueue';
import { processPlayerDamageSystem } from '../features/player/systems/processPlayerDamageSystem';
import { queueSkillEffect, drainSkillEffects, clearSkillEffects } from '../features/progression/skillEffectQueue';
import { releaseProgressionInput } from '../features/progression/progressionInput';
import { useWeaponInputStore } from '../features/weapon/stores/useWeaponInputStore';
import { useThrowableInputStore } from '../features/weapon/stores/useThrowableInputStore';
import { useCharacterInputStore } from '../features/player/stores/useCharacterInputStore';
import { updateWeaponInputSystem } from '../features/weapon/systems/updateWeaponInputSystem';
import { updateThrowableInputSystem } from '../features/weapon/systems/updateThrowableInputSystem';
import { updateReloadSystem } from '../features/weapon/systems/updateReloadSystem';
import { IsPlayer } from '../core/traits/IsPlayer';
import { WeaponRef } from '../core/traits/WeaponRef';
import { ThrowableRef } from '../core/traits/ThrowableRef';

const snapshot = { ...initialProgression(), revision: 4, level: 2, experience: 10, pendingChoices: 1,
  upgradeRanks: { VITALITY: 1 }, offer: { offerId: 'offer-1', options: ['MAGNET' as const] },
  stats: { ...initialProgression().stats, maxHealth: 120, reloadMultiplier: .6 } };
useProgressionStore.getState().apply({ state: snapshot, result: 'OK' });
useProgressionStore.getState().apply({ state: { ...snapshot, revision: 3, level: 1 }, result: 'OK' });
assert.equal(useProgressionStore.getState().snapshot.level, 2);
useProgressionStore.getState().apply({ state: snapshot, result: 'STALE_OFFER' });
assert.equal(useProgressionStore.getState().snapshot.pendingChoices, 1);
assert.equal(useProgressionStore.getState().snapshot.offer?.offerId, 'offer-1');

// Late health packets cannot overwrite a newer initial sync or heal.
usePlayerStatsStore.setState({ health: 100, maxHealth: 100, serverHealthRevision: -1 });
queuePlayerDamage({ hp: 120, maxHealth: 120, damage: 0, healthRevision: 4, initialSync: true });
queuePlayerDamage({ hp: 50, maxHealth: 100, damage: 50, healthRevision: 2 });
processPlayerDamageSystem();
assert.equal(usePlayerStatsStore.getState().health, 120);
assert.equal(usePlayerStatsStore.getState().maxHealth, 120);
let respawns = 0;
usePlayerDeathStore.setState({ status: 'dead', respawnPending: true, respawnHandler: () => { respawns++; return true; } });
queuePlayerDamage({ hp: 120, maxHealth: 120, damage: 0, healthRevision: 5 });
processPlayerDamageSystem();
assert.equal(respawns, 1);
assert.equal(usePlayerDeathStore.getState().status, 'alive');
queuePlayerDamage({ hp: 2000, maxHealth: 120, damage: 0, healthRevision: 6 });
processPlayerDamageSystem();
assert.equal(usePlayerStatsStore.getState().health, 120);

// Opening the menu consumes pending presses and cancels a prepared grenade.
const world = createWorld();
const entity = world.spawn(IsPlayer, WeaponRef, ThrowableRef);
useWeaponInputStore.getState().pressTrigger();
useWeaponInputStore.getState().pressReload();
useWeaponInputStore.getState().requestWeaponSwitch('PISTOL');
useThrowableInputStore.getState().pressThrow();
useCharacterInputStore.getState().setInputs({ forward: true, boost: true });
entity.set(ThrowableRef, { ...entity.get(ThrowableRef)!, isCooking: true });
useProgressionStore.setState({ open: true });
releaseProgressionInput();
updateWeaponInputSystem(world); updateThrowableInputSystem(world);
assert.equal(useCharacterInputStore.getState().forward, false);
assert.equal(entity.get(WeaponRef)!.triggerPressedThisFrame, false);
assert.equal(entity.get(WeaponRef)!.switchWeaponRequested, null);
assert.equal(entity.get(ThrowableRef)!.isCooking, false);
useProgressionStore.setState({ open: false });
updateWeaponInputSystem(world); updateThrowableInputSystem(world);
assert.equal(entity.get(WeaponRef)!.triggerPressedThisFrame, false);
assert.equal(entity.get(ThrowableRef)!.throwPressedThisFrame, false);

entity.set(WeaponRef, { ...entity.get(WeaponRef)!, isReloading: true, reloadStartedAt: performance.now() - 1000,
  ammoByWeaponId: { ...entity.get(WeaponRef)!.ammoByWeaponId, RIFLE: { magazineAmmo: 0, reserveAmmo: 24 } } });
updateReloadSystem(world);
assert.equal(entity.get(WeaponRef)!.isReloading, false); // 1450 * .6 = 870 ms
assert.equal(entity.get(WeaponRef)!.ammoByWeaponId.RIFLE.magazineAmmo, 24);
world.destroy();

const cast = { id: 'cast', playerId: 'p', skillId: 'PULSE' as const, origin: { x: 0, y: 500, z: 0 }, targets: [], radius: 5 };
queueSkillEffect(cast); queueSkillEffect(cast);
assert.equal(drainSkillEffects().length, 1);
for (let i = 0; i < 100; i++) queueSkillEffect({ ...cast, id: String(i) });
assert.equal(drainSkillEffects().length, 64);
clearSkillEffects();
useProgressionStore.getState().reset();
assert.equal(useProgressionStore.getState().snapshot.level, 1);
assert.equal(useProgressionStore.getState().snapshot.offer, null);
console.log('Progression snapshots, health ordering, input isolation, upgraded reload, and bounded skill effects passed.');

// Death snapshots supersede upgrades, close the choice UI, and reject delayed old offers.
useProgressionStore.getState().apply({ state: snapshot, result: 'OK' });
useProgressionStore.setState({ open: true, awaiting: true });
useProgressionStore.getState().apply({ state: { ...initialProgression(), revision: 5 }, result: 'OK' });
useProgressionStore.getState().apply({ state: snapshot, result: 'OK' });
assert.equal(useProgressionStore.getState().snapshot.level, 1);
assert.deepEqual(useProgressionStore.getState().snapshot.upgradeRanks, {});
assert.equal(useProgressionStore.getState().open, false);
assert.equal(useProgressionStore.getState().awaiting, false);

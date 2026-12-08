import assert from 'node:assert/strict';
import { createWorld } from 'koota';
import { PerspectiveCamera, Vector3 } from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { CharacterRef, type Character } from '../core/traits/CharacterRef';
import { useNetworkStore } from '../features/network/stores/useNetworkStore';
import { updateHitscanFireSystem } from '../features/weapon/systems/updateHitscanFireSystem';
import { IsPlayer } from '../core/traits/IsPlayer';
import { WeaponRef } from '../core/traits/WeaponRef';
import { initialProgression, useProgressionStore } from '../features/progression/useProgressionStore';
import { WEAPON_DEFS, SECONDARY_WEAPON_DEFS, setSecondaryWeaponId } from '../features/weapon/weaponDefs';
import { canReloadAmmo, completeReloadAmmo, getMagazineSize } from '../features/weapon/weaponAmmo';
import { updateReloadSystem } from '../features/weapon/systems/updateReloadSystem';
import { syncSecondaryWeaponSystem } from '../features/weapon/systems/syncSecondaryWeaponSystem';
import { syncWeaponHudSystem } from '../features/weapon/systems/syncWeaponHudSystem';
import { useWeaponHudStore } from '../features/weapon/stores/useWeaponHudStore';
import { pendingHits } from '../features/weapon/pendingHits';
import { pendingHitscanResults } from '../features/network/networkEventQueue';
import { processHitscanFeedback } from '../features/weapon/systems/processHitscanFeedback';
import { updateSecondaryGaugeSystem } from '../features/weapon/systems/updateSecondaryGaugeSystem';

const world = createWorld();
const entity = world.spawn(IsPlayer, WeaponRef);
setSecondaryWeaponId('PISTOL');

// The original full magazine becomes reloadable, without granting free ammo on selection.
const state = initialProgression();
useProgressionStore.getState().apply({ result: 'OK', state: {
  ...state, revision: 1, upgradeRanks: { EXTENDED_MAGAZINE: 1 },
  stats: { ...state.stats, magazineSizeMultiplier: 1.2 },
} });
updateReloadSystem(world);
assert.equal(entity.get(WeaponRef)!.ammoByWeaponId.RIFLE.magazineAmmo, 24);
syncWeaponHudSystem(world);
assert.equal((useWeaponHudStore.getState().ammo as { magazineSize: number }).magazineSize, 29);
entity.set(WeaponRef, { ...entity.get(WeaponRef)!, reloadPressedThisFrame: true });
updateReloadSystem(world);
assert.equal(entity.get(WeaponRef)!.isReloading, true);
entity.set(WeaponRef, { ...entity.get(WeaponRef)!, reloadPressedThisFrame: false,
  reloadStartedAt: performance.now() - 10000 });
updateReloadSystem(world);
assert.equal(entity.get(WeaponRef)!.ammoByWeaponId.RIFLE.magazineAmmo, 29);
assert.equal(entity.get(WeaponRef)!.isReloading, false);

// Every firearm scales from its own base capacity, including laser energy.
for (const [def, expected] of [
  [WEAPON_DEFS.RIFLE, 29], [SECONDARY_WEAPON_DEFS.PISTOL, 15],
  [SECONDARY_WEAPON_DEFS.GATLING, 180], [SECONDARY_WEAPON_DEFS.RPG, 2],
  [SECONDARY_WEAPON_DEFS.SNIPER, 6],
] as const) {
  assert.equal(getMagazineSize(def, 1.2), expected);
  assert.equal(getMagazineSize(def, 2), def === SECONDARY_WEAPON_DEFS.RPG ? 6 : def.magazineSize * 2);
  const ammo = { magazineAmmo: def.magazineSize, reserveAmmo: 1 };
  assert.equal(canReloadAmmo(ammo, def, 1.2), true);
  completeReloadAmmo(ammo, def, 1.2);
  assert.deepEqual(ammo, { magazineAmmo: expected, reserveAmmo: 0 });
  assert.equal(canReloadAmmo(ammo, def, 1.2), false);
  const empty = { magazineAmmo: 0, reserveAmmo: 0 };
  completeReloadAmmo(empty, def, 2);
  assert.equal(empty.magazineAmmo, 0);
}
for (const def of [SECONDARY_WEAPON_DEFS.LASER, SECONDARY_WEAPON_DEFS.KATANA]) {
  assert.equal(getMagazineSize(def, 2), def.dashDistance > 0 ? def.magazineSize : def.magazineSize * 2);
  assert.equal(canReloadAmmo({ magazineAmmo: 0, reserveAmmo: -1 }, def, 2), false);
}

// Swapping to a capstone starts with an expanded magazine.
useProgressionStore.getState().apply({ result: 'OK', state: {
  ...state, revision: 2, stats: { ...state.stats, secondaryWeapon: 'GATLING', magazineSizeMultiplier: 2 },
} });
syncSecondaryWeaponSystem(world);
assert.equal(entity.get(WeaponRef)!.ammoByWeaponId.PISTOL.magazineAmmo, 300);

// A confirmed sniper weak-point kill fills the expanded magazine too.
useProgressionStore.getState().apply({ result: 'OK', state: {
  ...state, revision: 3, upgradeRanks: { EXTENDED_MAGAZINE: 5, MASTER_SNIPER_RELOAD: 1 },
  stats: { ...state.stats, secondaryWeapon: 'SNIPER', magazineSizeMultiplier: 2 },
} });
syncSecondaryWeaponSystem(world);
entity.set(WeaponRef, { ...entity.get(WeaponRef)!, currentWeaponId: 'PISTOL', isReloading: true });
world.query(WeaponRef).updateEach(([weapon]) => { weapon.ammoByWeaponId.PISTOL.magazineAmmo = 0; });
pendingHits.add('sniper-kill', { shotId: 'sniper-kill', targetId: 'enemy', targetKind: 'enemy',
  weaponId: 'PISTOL', hitPosition: new Vector3(), hitDirection: new Vector3(0, 0, -1) }, performance.now());
pendingHitscanResults.push({ shotId: 'sniper-kill', targetId: 'enemy', weaponId: 'PISTOL',
  accepted: true, damage: 450, hp: 0, killed: true, weakPoint: true });
processHitscanFeedback(world);
assert.equal(entity.get(WeaponRef)!.ammoByWeaponId.PISTOL.magazineAmmo, 10);
assert.equal(entity.get(WeaponRef)!.isReloading, false);

// Death/reset restores the pistol and default capacity; old servers default to multiplier 1.
useProgressionStore.getState().reset();
syncSecondaryWeaponSystem(world);
assert.equal(entity.get(WeaponRef)!.ammoByWeaponId.PISTOL.magazineAmmo, 12);
const { magazineSizeMultiplier: _omitted, ...legacyStats } = state.stats;
useProgressionStore.getState().apply({ result: 'OK', state: {
  ...state, revision: 3, stats: legacyStats as typeof state.stats,
} });
assert.equal(useProgressionStore.getState().snapshot.stats.magazineSizeMultiplier, 1);

// Reproduce capstones receiving an older/default multiplier despite upgraded ranks.
// Exercise the held weapon, actual reload/energy refill, and HUD rather than only arithmetic.
let revision = 10;
for (const id of ['RPG', 'GATLING', 'SNIPER', 'LASER'] as const) {
  useProgressionStore.getState().apply({ result: 'OK', state: {
    ...state, revision: revision++, stats: { ...state.stats, secondaryWeapon: id },
  } });
  syncSecondaryWeaponSystem(world);
  entity.set(WeaponRef, { ...entity.get(WeaponRef)!, currentWeaponId: 'PISTOL', reloadPressedThisFrame: false });
  const def = SECONDARY_WEAPON_DEFS[id];
  const fullyExpanded = id === 'RPG' ? 6 : def.magazineSize * 2;
  assert.equal(entity.get(WeaponRef)!.ammoByWeaponId.PISTOL.magazineAmmo, def.magazineSize);
  useProgressionStore.getState().apply({ result: 'OK', state: {
    ...state, revision: revision++, upgradeRanks: { EXTENDED_MAGAZINE: 5 },
    stats: { ...legacyStats, secondaryWeapon: id } as typeof state.stats,
  } });
  assert.equal(useProgressionStore.getState().snapshot.stats.magazineSizeMultiplier, 2);
  syncSecondaryWeaponSystem(world); syncWeaponHudSystem(world);
  assert.equal((useWeaponHudStore.getState().ammo as { magazineSize: number }).magazineSize, fullyExpanded);
  if (id === 'LASER') {
    world.query(WeaponRef).updateEach(([weapon]) => { weapon.secondaryFiredAt = -10000; });
    updateSecondaryGaugeSystem(world, 10);
    assert.equal(entity.get(WeaponRef)!.ammoByWeaponId.PISTOL.magazineAmmo, 200);
    syncWeaponHudSystem(world);
    assert.equal(useWeaponHudStore.getState().gauge!.value, 1, 'expanded energy must display as 100%');
  } else {
    entity.set(WeaponRef, { ...entity.get(WeaponRef)!, reloadPressedThisFrame: true });
    updateReloadSystem(world);
    assert.equal(entity.get(WeaponRef)!.isReloading, true);
    entity.set(WeaponRef, { ...entity.get(WeaponRef)!, reloadPressedThisFrame: false, reloadStartedAt: -10000 });
    updateReloadSystem(world);
    assert.equal(entity.get(WeaponRef)!.ammoByWeaponId.PISTOL.magazineAmmo, fullyExpanded, `${id} must actually load its expanded capacity`);
  }
  useProgressionStore.getState().apply({ result: 'OK', state: {
    ...state, revision: revision++, upgradeRanks: { EXTENDED_MAGAZINE: 1 },
    stats: { ...state.stats, secondaryWeapon: id, magazineSizeMultiplier: 1 },
  } });
  assert.equal(useProgressionStore.getState().snapshot.stats.magazineSizeMultiplier, 1.2, 'default multiplier cannot erase an authoritative rank');
}
world.destroy();

// Reproduce the user's full RPG run: each successive rank must load and fire more rockets.
await RAPIER.init();
const rpgWorld = createWorld(), physics = new RAPIER.World({ x: 0, y: 0, z: 0 });
const body = physics.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
const shooter = rpgWorld.spawn(IsPlayer, WeaponRef, CharacterRef({ rigidBody: body,
  visualPosition: new Vector3(), up: new Vector3(0, 1, 0), aimForward: new Vector3(0, 0, -1),
  planarForward: new Vector3(0, 0, -1), isProne: false } as unknown as Character));
const camera = new PerspectiveCamera(50, 1, .1, 2000);
let rockets = 0;
const previousNetwork = useNetworkStore.getState();
useNetworkStore.setState({ roomId: '', syncWeaponFire: payload => {
  assert.equal(payload.secondary, 'RPG'); rockets++;
} });
try {
  for (let rank = 0; rank <= 5; rank++) {
    useProgressionStore.getState().apply({ result: 'OK', state: { ...state, revision: revision++,
      upgradeRanks: { EXTENDED_MAGAZINE: rank },
      stats: { ...state.stats, secondaryWeapon: 'RPG', magazineSizeMultiplier: 1 + .2 * rank } } });
    syncSecondaryWeaponSystem(rpgWorld);
    rpgWorld.query(WeaponRef).updateEach(([weapon]) => {
      weapon.currentWeaponId = 'PISTOL'; weapon.ammoByWeaponId.PISTOL.magazineAmmo = 0;
      weapon.isReloading = false; weapon.reloadPressedThisFrame = true;
    });
    updateReloadSystem(rpgWorld);
    rpgWorld.query(WeaponRef).updateEach(([weapon]) => { weapon.reloadPressedThisFrame = false; weapon.reloadStartedAt = -10000; });
    updateReloadSystem(rpgWorld); syncWeaponHudSystem(rpgWorld);
    assert.equal(shooter.get(WeaponRef)!.ammoByWeaponId.PISTOL.magazineAmmo, rank + 1, `rank ${rank}: actual RPG reload capacity`);
    assert.equal((useWeaponHudStore.getState().ammo as { magazineSize: number }).magazineSize, rank + 1);
    for (let shot = 0; shot <= rank; shot++) {
      rpgWorld.query(WeaponRef).updateEach(([weapon]) => { weapon.triggerPressedThisFrame = true; weapon.fireCooldownUntil = 0; });
      updateHitscanFireSystem(rpgWorld, physics, camera);
      assert.equal(shooter.get(WeaponRef)!.ammoByWeaponId.PISTOL.magazineAmmo, rank - shot);
      assert.equal(shooter.get(WeaponRef)!.isReloading, shot === rank, 'RPG must reload only after the expanded magazine empties');
    }
  }
  assert.equal(rockets, 21, 'ranks 0..5 must fire 1+2+3+4+5+6 rockets');
} finally {
  rpgWorld.destroy(); physics.free();
  useNetworkStore.setState({ roomId: previousNetwork.roomId, syncWeaponFire: previousNetwork.syncWeaponFire });
}
useProgressionStore.getState().reset();
console.log('Magazine capacity, reload, HUD, capstone swap, exclusions, reset and RPG ranks 0..5 firing 1..6 rockets passed.');

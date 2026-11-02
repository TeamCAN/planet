import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWorld } from 'koota';
import * as THREE from 'three';
import { IsPlayer } from '../core/traits/IsPlayer';
import { WeaponRef } from '../core/traits/WeaponRef';
import { applyBodyScale, clampBodyScale } from '../features/player/bodyScale';
import { applyMovementBurst, clearMovementBurst, startMovementBurst } from '../features/player/movementBurst';
import { upgrades, WEAPON_PATHS } from '../features/progression/catalog';
import { initialProgression, useProgressionStore } from '../features/progression/useProgressionStore';
import { syncSecondaryWeaponSystem } from '../features/weapon/systems/syncSecondaryWeaponSystem';
import { updateReloadSystem } from '../features/weapon/systems/updateReloadSystem';
import { SECONDARY_GAUGE, updateSecondaryGaugeSystem } from '../features/weapon/systems/updateSecondaryGaugeSystem';
import {
  ENEMY_WEAK_POINT, getSecondaryWeaponId, getWeaponDef, getWeaponRecoilSettings, isFirearmWeaponDefinition,
  SECONDARY_WEAPON_DEFS, WEAPON_DEFS, type SecondaryWeaponId,
} from '../features/weapon/weaponDefs';

// Cross-language contract: the capstone weapon table is duplicated in PlayerProgression.Secondary.
const server = readFileSync('../backend/src/main/java/com/example/planet_server/dedicated/PlayerProgression.java', 'utf8');
for (const id of Object.keys(SECONDARY_WEAPON_DEFS) as SecondaryWeaponId[]) {
  const row = server.match(new RegExp(`\\b${id}\\(([^)]*)\\)[,;]`));
  assert.ok(row, `server Secondary.${id} missing`);
  const [upgrade, , playerDamage, fireRate, range, , , dashDistance] = row[1].split(',').map(value => value.trim());
  const def = SECONDARY_WEAPON_DEFS[id];
  // 연사 속도는 쿨타임으로 적기 쉽게 `1 / 1.5`처럼 나눗셈으로 둘 수 있다.
  assert.ok(Math.abs(fireRate.split('/').map(Number).reduce((a, b) => a / b) - def.fireRate) < 1e-12, `${id} fire rate`);
  assert.equal(Number(playerDamage), def.playerDamage, `${id} player damage`);
  assert.equal(Number(dashDistance), def.dashDistance, `${id} dash distance`);
  // A dash weapon has no bullet on the server; the client range is only its reach.
  if (def.dashDistance === 0) assert.equal(Number(range), def.range, `${id} range`);
  if (id !== 'PISTOL') assert.ok(upgrades[upgrade.replace('Upgrade.', '') as keyof typeof upgrades]?.maxRank === 1, `${id} capstone card`);
}
for (const id of server.match(/enum Upgrade \{([\s\S]*?);/)![1].match(/[A-Z_]+(?=\()/g)!) {
  assert.ok(upgrades[id as keyof typeof upgrades], `catalog entry for ${id}`);
}
// 갈래 강화 쌍과 순서도 서버 Secondary.paths()와 같아야 leva의 path A/B가 맞는 쪽을 올린다.
for (const [weapon, paths] of Object.entries(WEAPON_PATHS)) {
  const row = server.match(new RegExp(`case ${weapon} -> List\\.of\\(Upgrade\\.(\\w+), Upgrade\\.(\\w+)\\)`));
  assert.deepEqual(row?.slice(1, 3), [...paths!], `${weapon} paths`);
}

// An older server snapshot without the new stats must not break movement or weapons.
const legacy = initialProgression();
const { maxHealth, regeneration, armor, pickupRadius, rifleDamage, pistolDamage, fireRateMultiplier, reloadMultiplier } = legacy.stats;
useProgressionStore.getState().apply({ result: 'OK', state: { ...legacy, revision: 1,
  stats: { maxHealth, regeneration, armor, pickupRadius, rifleDamage, pistolDamage, fireRateMultiplier, reloadMultiplier } as typeof legacy.stats } });
assert.equal(useProgressionStore.getState().snapshot.stats.moveSpeedMultiplier, 1);
assert.equal(useProgressionStore.getState().snapshot.stats.secondaryWeapon, 'PISTOL');

// Taking a capstone swaps the secondary slot: definition, recoil and a full new magazine.
const world = createWorld();
const entity = world.spawn(IsPlayer, WeaponRef);
entity.set(WeaponRef, { ...entity.get(WeaponRef)!, currentWeaponId: 'PISTOL', isReloading: true,
  ammoByWeaponId: { ...entity.get(WeaponRef)!.ammoByWeaponId, PISTOL: { magazineAmmo: 3, reserveAmmo: -1 } } });
const withSecondary = (secondaryWeapon: SecondaryWeaponId, revision: number) => useProgressionStore.getState().apply({
  result: 'OK', state: { ...initialProgression(), revision, stats: { ...initialProgression().stats, secondaryWeapon } } });
withSecondary('GATLING', 2);
syncSecondaryWeaponSystem(world);
assert.equal(getSecondaryWeaponId(), 'GATLING');
assert.equal(entity.get(WeaponRef)!.ammoByWeaponId.PISTOL.magazineAmmo, 150);
assert.equal(entity.get(WeaponRef)!.isReloading, false);
const gatling = getWeaponDef('PISTOL');
assert.ok(isFirearmWeaponDefinition(gatling) && gatling.fireRate === 18 && gatling.id === 'PISTOL');
assert.equal(getWeaponRecoilSettings('PISTOL').recoilPitch, SECONDARY_WEAPON_DEFS.GATLING.recoilPitch);
assert.equal(getWeaponDef('RIFLE'), WEAPON_DEFS.RIFLE);
// The katana never reloads: a reload press on a dash weapon must not start one.
withSecondary('KATANA', 3);
syncSecondaryWeaponSystem(world);
entity.set(WeaponRef, { ...entity.get(WeaponRef)!, reloadPressedThisFrame: true });
updateReloadSystem(world);
assert.equal(entity.get(WeaponRef)!.isReloading, false);
// Laser energy never reloads; it refills on its own once firing has paused.
withSecondary('LASER', 4);
syncSecondaryWeaponSystem(world);
const laserWeapon = () => entity.get(WeaponRef)!;
entity.set(WeaponRef, { ...laserWeapon(), reloadPressedThisFrame: true, secondaryFiredAt: performance.now(),
  ammoByWeaponId: { ...laserWeapon().ammoByWeaponId, PISTOL: { magazineAmmo: 10, reserveAmmo: -1 } } });
updateReloadSystem(world);
assert.equal(laserWeapon().isReloading, false);
updateSecondaryGaugeSystem(world, 1);
assert.equal(laserWeapon().ammoByWeaponId.PISTOL.magazineAmmo, 10); // still inside the regen delay
entity.set(WeaponRef, { ...laserWeapon(), secondaryFiredAt: performance.now() - SECONDARY_GAUGE.energyRegenDelayMs - 1 });
updateSecondaryGaugeSystem(world, 1);
assert.equal(laserWeapon().ammoByWeaponId.PISTOL.magazineAmmo, 10 + SECONDARY_GAUGE.energyRegenPerSecond);
updateSecondaryGaugeSystem(world, 60);
assert.equal(laserWeapon().ammoByWeaponId.PISTOL.magazineAmmo, SECONDARY_WEAPON_DEFS.LASER.magazineSize);
// Gatling heat locks the gun at the top and releases it only after cooling to the resume mark.
withSecondary('GATLING', 5);
syncSecondaryWeaponSystem(world);
entity.set(WeaponRef, { ...entity.get(WeaponRef)!, secondaryHeat: 1, secondaryOverheated: true, secondaryFiredAt: performance.now() });
updateSecondaryGaugeSystem(world, 1);
assert.equal(entity.get(WeaponRef)!.secondaryOverheated, true);
assert.ok(Math.abs(entity.get(WeaponRef)!.secondaryHeat - (1 - SECONDARY_GAUGE.heatCoolPerSecond)) < 1e-9);
updateSecondaryGaugeSystem(world, 1);
assert.equal(entity.get(WeaponRef)!.secondaryOverheated, false);
// Overheating must come before the magazine runs dry, or the gauge would never matter.
assert.ok(Math.ceil(1 / SECONDARY_GAUGE.heatPerShot) < SECONDARY_WEAPON_DEFS.GATLING.magazineSize / 2);
// A new weapon starts cold.
entity.set(WeaponRef, { ...entity.get(WeaponRef)!, secondaryHeat: 0.9, secondaryOverheated: true });
// Death resets the run, which returns the pistol with its own magazine.
withSecondary('PISTOL', 6);
syncSecondaryWeaponSystem(world);
assert.equal(getWeaponDef('PISTOL').label, 'Pistol');
assert.equal(entity.get(WeaponRef)!.ammoByWeaponId.PISTOL.magazineAmmo, WEAPON_DEFS.PISTOL.magazineSize);
assert.equal(entity.get(WeaponRef)!.secondaryOverheated, false);
assert.equal(entity.get(WeaponRef)!.secondaryHeat, 0);
world.destroy();

// The weak point the scope shows is the one the server judges.
const runtimeSource = readFileSync('../backend/src/main/java/com/example/planet_server/dedicated/DedicatedRoomRuntime.java', 'utf8');
assert.match(runtimeSource, new RegExp(`WEAK_POINT_HEIGHT = ${ENEMY_WEAK_POINT.height}, WEAK_POINT_RADIUS = ${ENEMY_WEAK_POINT.radius},`));

// A burst covers exactly its distance, stays on the ground plane, and ends.
const up = new THREE.Vector3(0, 1, 0);
const travelled = new THREE.Vector3();
startMovementBurst(new THREE.Vector3(1, 1, 0), 7, 90);
for (let frame = 0; frame < 30; frame++) {
  const movement = new THREE.Vector3();
  applyMovementBurst(movement, up, 1 / 60);
  travelled.add(movement);
}
assert.ok(Math.abs(travelled.length() - 7) < 1e-9);
assert.ok(Math.abs(travelled.y) < 1e-9);
startMovementBurst(new THREE.Vector3(0, 0, 1), 5, 100);
clearMovementBurst();
assert.equal(applyMovementBurst(new THREE.Vector3(), up, 1), undefined);
const idle = new THREE.Vector3();
applyMovementBurst(idle, up, 1);
assert.equal(idle.length(), 0);

// Shrinking keeps the feet on the ground and ignores malformed remote values.
const scale = new THREE.Vector3(1, 1, 1), offset = new THREE.Vector3();
applyBodyScale(scale, offset, 0.6);
assert.deepEqual(scale.toArray(), [0.6, 0.6, 0.6]);
assert.ok(Math.abs(offset.y + 0.4) < 1e-9); // standing extent 1 * (1 - 0.6)
assert.equal(clampBodyScale(undefined), 1);
assert.equal(clampBodyScale(Number.NaN), 1);
assert.equal(clampBodyScale(0.01), 0.5);
assert.equal(clampBodyScale(3), 1);

useProgressionStore.getState().reset();
console.log('Capstone weapon contract, legacy stats, secondary swap, movement burst and body scale passed.');

// Grenade stock follows the server: a throw is predicted locally, every snapshot then wins.
{
  const { ThrowableRef } = await import('../core/traits/ThrowableRef');
  const { syncGrenadeStockSystem } = await import('../features/weapon/systems/syncGrenadeStockSystem');
  const stockWorld = createWorld();
  const thrower = stockWorld.spawn(IsPlayer, ThrowableRef);
  const serverStock = (grenades: number, maxGrenades: number, revision: number) => useProgressionStore.getState().apply({
    result: 'OK', state: { ...initialProgression(), revision, stats: { ...initialProgression().stats, grenades, maxGrenades } } });
  syncGrenadeStockSystem(stockWorld); // no server snapshot yet: the local count stands
  assert.equal(thrower.get(ThrowableRef)!.carryCount, 2);
  thrower.set(ThrowableRef, { ...thrower.get(ThrowableRef)!, carryCount: 1 }); // predicted throw
  serverStock(1, 2, 1);
  syncGrenadeStockSystem(stockWorld);
  assert.equal(thrower.get(ThrowableRef)!.carryCount, 1);
  serverStock(4, 4, 2); // refill pack with an upgraded pouch
  syncGrenadeStockSystem(stockWorld);
  assert.equal(thrower.get(ThrowableRef)!.carryCount, 4);
  thrower.set(ThrowableRef, { ...thrower.get(ThrowableRef)!, carryCount: 3 });
  syncGrenadeStockSystem(stockWorld); // same snapshot again must not undo the prediction
  assert.equal(thrower.get(ThrowableRef)!.carryCount, 3);
  // A refused throw comes back with the same revision; the server count must still win.
  thrower.set(ThrowableRef, { ...thrower.get(ThrowableRef)!, carryCount: 2 });
  serverStock(4, 4, 2);
  syncGrenadeStockSystem(stockWorld);
  assert.equal(thrower.get(ThrowableRef)!.carryCount, 4);
  // A respawned player starts from its default pouch and picks up the server count at once.
  const respawned = stockWorld.spawn(IsPlayer, ThrowableRef);
  assert.equal(respawned.get(ThrowableRef)!.carryCount, 2);
  syncGrenadeStockSystem(stockWorld);
  assert.equal(respawned.get(ThrowableRef)!.carryCount, 4);
  stockWorld.destroy();
  useProgressionStore.getState().reset();
  console.log('Grenade stock sync passed.');
}

// Quick reload reaches every weapon: magazines reload faster, laser energy refills faster, the katana comes back sooner.
{
  const { getFireIntervalMs } = await import('../features/weapon/systems/updateHitscanFireSystem');
  const upgraded = { fireRateMultiplier: 1, reloadMultiplier: 0.6 };
  assert.equal(getFireIntervalMs(SECONDARY_WEAPON_DEFS.KATANA, true, upgraded), 900);
  assert.equal(getFireIntervalMs(SECONDARY_WEAPON_DEFS.SNIPER, false, upgraded), 1000 / 1.1);
  const regenWorld = createWorld();
  const shooter = regenWorld.spawn(IsPlayer, WeaponRef);
  useProgressionStore.getState().apply({ result: 'OK', state: { ...initialProgression(), revision: 1,
    stats: { ...initialProgression().stats, secondaryWeapon: 'LASER', energyRegenMultiplier: 2 } } });
  syncSecondaryWeaponSystem(regenWorld);
  shooter.set(WeaponRef, { ...shooter.get(WeaponRef)!, secondaryFiredAt: performance.now() - 5000,
    ammoByWeaponId: { ...shooter.get(WeaponRef)!.ammoByWeaponId, PISTOL: { magazineAmmo: 0, reserveAmmo: -1 } } });
  updateSecondaryGaugeSystem(regenWorld, 1);
  assert.equal(shooter.get(WeaponRef)!.ammoByWeaponId.PISTOL.magazineAmmo, SECONDARY_GAUGE.energyRegenPerSecond * 2);
  regenWorld.destroy();
  useProgressionStore.getState().reset();
  syncSecondaryWeaponSystem(createWorld());
  console.log('Reload upgrade coverage passed.');
}

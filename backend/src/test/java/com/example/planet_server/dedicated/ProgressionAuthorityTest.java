package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;
import static com.example.planet_server.dedicated.CombatAuthorityTest.*;
import static com.example.planet_server.dedicated.PlayerProgression.Upgrade.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.Test;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.*;
import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;

class ProgressionAuthorityTest {
    final AtomicLong now = new AtomicLong(10000);
    final DedicatedRoomRuntime runtime = new DedicatedRoomRuntime(now::get);
    ProgressionAuthorityTest() {
        runtime.createRoom("a"); runtime.setTerrain(new CombatCollisionWorld(List.of())); player("p");
    }
    void player(String id) { runtime.apply("a", id, new DedicatedNetworkMessage("transform", transform(0,500,0), id)); }
    PlayerProgression progress(String id) throws Exception {
        Map<String, PlayerProgression> states = field(runtime, "a", "progression"); return states.get(id);
    }
    Map<String, Double> health() throws Exception { return field(runtime, "a", "playerHealth"); }
    void item(String id, String kind, double distance) throws Exception {
        Map<String, AtomicReference<ItemSnapshot>> items = field(runtime, "a", "items");
        items.put(id, new AtomicReference<>(new ItemSnapshot(id, kind, new Position(distance,500,0), new Position(0,1,0), true)));
    }
    void enemy(String id, double hp, double distance) throws Exception {
        Map<String, AtomicReference<EnemySnapshot>> enemies = field(runtime, "a", "enemies");
        enemies.put(id, new AtomicReference<>(new EnemySnapshot(id, new Position(0,500,distance), Rotation.IDENTITY,hp,hp,false,0)));
    }
    @Test void concurrentPickupAwardsExactlyOnePlayerAndDuplicateCannotGrantXp() throws Exception {
        player("q"); item("i", "DUMMY_DROP_ELITE", 0);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var a = pool.submit(() -> runtime.applyItemPickupRequest("a", "p", JSON.createObjectNode().put("itemId", "i")));
            var b = pool.submit(() -> runtime.applyItemPickupRequest("a", "q", JSON.createObjectNode().put("itemId", "i")));
            assertThat((a.get().isPresent() ? 1 : 0) + (b.get().isPresent() ? 1 : 0)).isEqualTo(1);
        }
        var p = progress("p").snapshot(now.get()); var q = progress("q").snapshot(now.get());
        assertThat(p.pendingChoices() + q.pendingChoices()).isEqualTo(2);
        assertThat(p.experience() + q.experience()).isZero();
        assertThat(runtime.applyItemPickupRequest("a", "p", JSON.createObjectNode().put("itemId", "i"))).isEmpty();
        item("ordinary", "DUMMY_DROP", 0);
        player("r");
        runtime.applyItemPickupRequest("a", "r", JSON.createObjectNode().put("itemId", "ordinary"));
        assertThat(progress("r").snapshot(0).experience()).isEqualTo(10);
    }
    @Test void magnetExtendsPickupButDoesNotAcceptStaleTransforms() throws Exception {
        item("i", "DUMMY_DROP", 4);
        var request = JSON.createObjectNode().put("itemId", "i");
        assertThat(runtime.applyItemPickupRequest("a", "p", request)).isEmpty();
        PlayerProgressionTest.acquire(progress("p"), MAGNET, 1);
        now.addAndGet(1000);
        assertThat(runtime.applyItemPickupRequest("a", "p", request)).isEmpty();
        player("p"); assertThat(runtime.applyItemPickupRequest("a", "p", request)).isPresent();
    }
    @Test void regenerationDoesNotReviveAndRespawnRestoresBaseStats() throws Exception {
        PlayerProgressionTest.acquire(progress("p"), VITALITY, 5);
        PlayerProgressionTest.acquire(progress("p"), REGENERATION, 5);
        health().put("p", 190.0);
        runtime.tickProgression("a"); now.addAndGet(1000); player("p"); runtime.tickProgression("a");
        assertThat(health().get("p")).isEqualTo(195);
        runtime.requestPlayerDeath("a", "p");
        assertThat(health().get("p")).isZero();
        now.addAndGet(1000); player("p"); runtime.tickProgression("a");
        assertThat(health().get("p")).isZero();
        var respawn = runtime.requestPlayerRespawn("a", "p").orElseThrow();
        assertThat(respawn.hp()).isEqualTo(100); assertThat(respawn.maxHealth()).isEqualTo(100);
        assertThat(progress("p").snapshot(0).level()).isEqualTo(1);
    }
    @Test void selectionRequiresLifeSceneAndCurrentOfferAndVitalityHealsOnlyOnce() throws Exception {
        progress("p").addExperience(Integer.MAX_VALUE);
        // Consume offered cards until VITALITY appears; there are only 55 non-repeat ranks.
        for (int i = 0; i < 55 && !progress("p").snapshot(0).offer().options().contains("VITALITY"); i++) {
            var s = progress("p").snapshot(0); progress("p").select(s.offer().offerId(), s.offer().options().getFirst(), s.revision());
        }
        var s = progress("p").snapshot(0);
        var request = JSON.createObjectNode().put("offerId", s.offer().offerId()).put("upgradeId", "VITALITY").put("expectedRevision", s.revision());
        health().put("p", 50.0);
        assertThat(runtime.progressionRequest("a", "p", "progressionSelectRequest", request).orElseThrow().result()).isEqualTo("OK");
        assertThat(health().get("p")).isEqualTo(90);
        assertThat(runtime.progressionRequest("a", "p", "progressionSelectRequest", request).orElseThrow().result()).isEqualTo("STALE_OFFER");
        assertThat(health().get("p")).isEqualTo(90);
        runtime.requestPlayerDeath("a", "p");
        assertThat(runtime.progressionRequest("a", "p", "progressionSelectRequest", request).orElseThrow().result()).isEqualTo("NOT_ALIVE");
        player("q"); var outside = transform(0,500,0).put("scene", "PLANET");
        runtime.apply("a", "q", new DedicatedNetworkMessage("transform", outside, "q"));
        assertThat(runtime.progressionRequest("a", "q", "progressionSelectRequest", request).orElseThrow().result()).isEqualTo("NOT_ALIVE");
    }
    @Test void automaticWeaponsShareDeathAndDropAuthorityAndStopOutsideCombat() throws Exception {
        PlayerProgressionTest.acquire(progress("p"), ARC_BOLT, 1);
        PlayerProgressionTest.acquire(progress("p"), PULSE, 1);
        enemy("victim", 1, 3);
        runtime.tickProgression("a");
        assertThat(runtime.drainEnemyDeaths("a")).hasSize(1);
        assertThat(runtime.drainItemState("a")).hasSize(1);
        assertThat(runtime.drainSkills("a")).isNotEmpty();
        runtime.tickProgression("a"); assertThat(runtime.drainEnemyDeaths("a")).isEmpty();
        enemy("outside", 1, 3); now.addAndGet(5000);
        runtime.apply("a", "p", new DedicatedNetworkMessage("transform", transform(0,500,0).put("scene", "PLANET"), "p"));
        runtime.tickProgression("a"); assertThat(runtime.drainEnemyDeaths("a")).isEmpty();
    }
    @Test void automaticWeaponsRespectTerrainOcclusion() throws Exception {
        PlayerProgressionTest.acquire(progress("p"), ARC_BOLT, 1);
        PlayerProgressionTest.acquire(progress("p"), PULSE, 1);
        runtime.setTerrain(new CombatCollisionWorld(List.of(new float[] {-20,480,2, 20,480,2, 0,530,2})));
        enemy("behind-wall", 1, 3); runtime.tickProgression("a");
        assertThat(runtime.drainEnemyDeaths("a")).isEmpty();
        assertThat(runtime.drainSkills("a")).isEmpty();
    }
    @Test void departureClearsProgressionAndFireRateAllowsUpgradedCadence() throws Exception {
        progress("p").addExperience(40); runtime.removePlayer("a", "p"); player("p");
        assertThat(progress("p").snapshot(0).level()).isEqualTo(1);
        var budget = new CombatBudget(0);
        for (int i = 1; i <= 100; i++) {
            budget.refill(i * 75L - 1); // scheduler refill must retain the upgraded rate
            assertThat(budget.fire(Integer.toString(i), "RIFLE", i * 75L, 1.5)).isTrue();
        }
        assertThat(budget.fire("101", "RIFLE", 7500, 1.5)).isTrue();
        assertThat(budget.fire("102", "RIFLE", 7500, 1.5)).isFalse();
    }

    @Test void upgradedDamageArmorAndShieldAffectActualCombat() throws Exception {
        PlayerProgressionTest.acquire(progress("p"), RIFLE_POWER, 5);
        PlayerProgressionTest.acquire(progress("p"), ARMOR, 5);
        PlayerProgressionTest.acquire(progress("p"), SHIELD, 1);
        var shot = shot(1, "e", "RIFLE");
        shot.withObject("/direction").put("y", 0).put("z", 1);
        shot.withObject("/hitDirection").put("y", 0).put("z", 1);
        enemy("e", 100, 3);
        assertThat(runtime.applyWeaponFire("a", "p", shot)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "p", shot).orElseThrow().damage()).isEqualTo(43.75);
        now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS); player("p"); // past the Ember spawn protection
        enemy("contact", 100, .5); health().put("p", 100.0);
        runtime.tickEnemyMovement("a");
        assertThat(health().get("p")).isEqualTo(93);
        assertThat(runtime.progressionRequest("a", "p", "activeSkillRequest", JSON.createObjectNode()).orElseThrow().result()).isEqualTo("OK");
        now.addAndGet(800); player("p"); runtime.tickEnemyMovement("a");
        assertThat(health().get("p")).isEqualTo(93);
        runtime.requestPlayerDeath("a", "p"); // environmental death bypasses combat shield
        assertThat(health().get("p")).isZero();
    }

    double enemyHp(String id) throws Exception {
        Map<String, AtomicReference<EnemySnapshot>> enemies = field(runtime, "a", "enemies");
        return enemies.get(id).get().hp();
    }
    /** A secondary-slot shot fired level along +z from the player. */
    com.fasterxml.jackson.databind.node.ObjectNode forwardShot(long id, String target) {
        var shot = shot(id, target, "PISTOL");
        shot.withObject("/direction").put("y", 0).put("z", 1);
        shot.withObject("/hitDirection").put("y", 0).put("z", 1);
        return shot;
    }
    @Test void healthPackHealsTheHurtAndIsLeftByTheHealthy() throws Exception {
        item("pack", DedicatedRoomRuntime.HEALTH_PACK, 0);
        var request = JSON.createObjectNode().put("itemId", "pack");
        assertThat(runtime.applyItemPickupRequest("a", "p", request)).isEmpty();
        health().put("p", 30.0);
        assertThat(runtime.applyItemPickupRequest("a", "p", request)).isPresent();
        assertThat(health().get("p")).isEqualTo(30 + DedicatedRoomRuntime.HEALTH_PACK_HEAL);
        assertThat(progress("p").snapshot(0).experience()).isZero();
        assertThat(runtime.applyItemPickupRequest("a", "p", request)).isEmpty();
        item("capped", DedicatedRoomRuntime.HEALTH_PACK, 0); health().put("p", 90.0);
        assertThat(runtime.applyItemPickupRequest("a", "p", JSON.createObjectNode().put("itemId", "capped"))).isPresent();
        assertThat(health().get("p")).isEqualTo(100);
    }
    @Test void healthPacksAppearNearThePlayerOnAnIntervalAndStayCapped() throws Exception {
        Map<String, AtomicReference<ItemSnapshot>> items = field(runtime, "a", "items");
        runtime.tickEnemies("a");
        assertThat(items).isEmpty();
        for (int i = 0; i < 6; i++) {
            now.addAndGet(DedicatedRoomRuntime.HEALTH_PACK_INTERVAL_MS); player("p"); runtime.tickEnemies("a");
        }
        assertThat(items.values()).filteredOn(item -> DedicatedRoomRuntime.GRENADE_PACK.equals(item.get().itemType())).hasSize(1);
        var packs = items.values().stream().map(AtomicReference::get)
                .filter(item -> DedicatedRoomRuntime.HEALTH_PACK.equals(item.itemType())).toList();
        assertThat(packs).hasSize(2).allMatch(pack -> DedicatedRoomRuntime.HEALTH_PACK.equals(pack.itemType()));
        for (var pack : packs) {
            double distance = Vec3.fromPosition(pack.position()).distanceTo(new Vec3(0, 500, 0));
            assertThat(distance).isBetween(15.0, 65.0);
        }
    }
    @Test void rocketSplashesAroundTheFirstEnemyOnTheRay() throws Exception {
        PlayerProgressionTest.capstone(progress("p"), ULT_RPG);
        enemy("front", 1000, 10); enemy("near", 1000, 13); enemy("far", 1000, 30);
        var shot = forwardShot(1, "front");
        assertThat(runtime.applyWeaponFire("a", "p", shot)).isTrue();
        assertThat(enemyHp("front")).isEqualTo(540); // direct 230 + blast 230
        assertThat(enemyHp("near")).isEqualTo(816); // 3 m from the blast: 230 * (1 - .6 * 3 / 9)
        assertThat(enemyHp("far")).isEqualTo(1000);
        assertThat(runtime.drainSkills("a")).singleElement().matches(skill -> skill.skillId().equals("ROCKET"));
        // The server already judged the direct hit, so a client candidate cannot add it again.
        assertThat(runtime.applyHitscanCandidate("a", "p", shot).orElseThrow().accepted()).isFalse();
        assertThat(enemyHp("front")).isEqualTo(540);
        // The budget follows the capstone interval, not the pistol: past the shared two-shot burst,
        // a third rocket inside the same window is refused where a third pistol shot would pass.
        now.addAndGet(400); player("p");
        assertThat(runtime.applyWeaponFire("a", "p", forwardShot(2, "front"))).isTrue();
        assertThat(runtime.applyWeaponFire("a", "p", forwardShot(3, "front"))).isFalse();
    }
    @Test void katanaCutsEveryEnemyAlongTheDashAndHasNoBullet() throws Exception {
        PlayerProgressionTest.capstone(progress("p"), ULT_KATANA);
        enemy("first", 1000, 5); enemy("second", 300, 12); enemy("beyond", 1000, 20);
        var shot = forwardShot(1, "first");
        assertThat(runtime.applyWeaponFire("a", "p", shot)).isTrue();
        assertThat(enemyHp("first")).isEqualTo(680);
        assertThat(runtime.drainEnemyDeaths("a")).singleElement().matches(death -> death.id().equals("second"));
        assertThat(enemyHp("beyond")).isEqualTo(1000);
        assertThat(runtime.drainSkills("a")).singleElement().matches(skill -> skill.skillId().equals("SLASH"));
        assertThat(runtime.applyHitscanCandidate("a", "p", shot).orElseThrow().accepted()).isFalse();
        assertThat(enemyHp("first")).isEqualTo(680);
    }
    @Test void sniperDoublesDamageOnlyThroughTheWeakPoint() throws Exception {
        PlayerProgressionTest.capstone(progress("p"), ULT_SNIPER);
        enemy("body", 2000, 10); enemy("weak", 2000, 10);
        // A shot through the lower body passes well under the weak point.
        var body = forwardShot(1, "body"); body.withObject("/origin").put("y", 499.4);
        assertThat(runtime.applyWeaponFire("a", "p", body)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "p", body).orElseThrow().damage()).isEqualTo(450);
        now.addAndGet(2000); player("p");
        var weak = forwardShot(2, "weak");
        weak.withObject("/origin").put("y", 500 + DedicatedRoomRuntime.WEAK_POINT_HEIGHT);
        assertThat(runtime.applyWeaponFire("a", "p", weak)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "p", weak).orElseThrow().damage())
                .isEqualTo(450 * DedicatedRoomRuntime.WEAK_POINT_MULTIPLIER);
        // The rifle shares the ray maths but earns no weak point bonus.
        now.addAndGet(2000); player("p");
        var rifle = shot(3, "weak", "RIFLE");
        rifle.withObject("/origin").put("y", 500 + DedicatedRoomRuntime.WEAK_POINT_HEIGHT);
        rifle.withObject("/direction").put("y", 0).put("z", 1); rifle.withObject("/hitDirection").put("y", 0).put("z", 1);
        assertThat(runtime.applyWeaponFire("a", "p", rifle)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "p", rifle).orElseThrow().damage()).isEqualTo(43.75);
    }
    com.fasterxml.jackson.databind.node.ObjectNode grenade(String id, double z) {
        var data = JSON.createObjectNode().put("grenadeId", id);
        data.putObject("position").put("x", 0).put("y", 500).put("z", z);
        return data;
    }
    @Test void grenadesSpendServerStockAndOnlyThrownOnesDamageEnemies() throws Exception {
        enemy("close", 1000, 10); enemy("edge", 1000, 16); enemy("out", 1000, 30);
        // An explosion nobody threw is relayed for its looks but hurts nothing.
        runtime.applyGrenadeExplode("a", "p", grenade("forged", 10));
        assertThat(enemyHp("close")).isEqualTo(1000);
        assertThat(runtime.applyGrenadeThrow("a", "p", grenade("g1", 0))).isTrue();
        assertThat(runtime.applyGrenadeThrow("a", "p", grenade("g1", 0))).isFalse(); // replayed id
        runtime.applyGrenadeExplode("a", "p", grenade("g1", 10));
        assertThat(enemyHp("close")).isEqualTo(750);
        assertThat(enemyHp("edge")).isEqualTo(1000 - 250 * (1 - .6 * 6 / 7));
        assertThat(enemyHp("out")).isEqualTo(1000);
        runtime.applyGrenadeExplode("a", "p", grenade("g1", 10)); // one grenade, one blast
        assertThat(enemyHp("close")).isEqualTo(750);
        assertThat(runtime.applyGrenadeThrow("a", "p", grenade("g2", 0))).isTrue();
        assertThat(progress("p").stats().grenades()).isZero();
        assertThat(runtime.applyGrenadeThrow("a", "p", grenade("g3", 0))).isFalse(); // empty pouch
        // A pack refills an empty pouch and is left alone by a full one.
        item("pack", DedicatedRoomRuntime.GRENADE_PACK, 0); item("spare", DedicatedRoomRuntime.GRENADE_PACK, 0);
        assertThat(runtime.applyItemPickupRequest("a", "p", JSON.createObjectNode().put("itemId", "pack"))).isPresent();
        assertThat(progress("p").stats().grenades()).isEqualTo(2);
        assertThat(runtime.applyItemPickupRequest("a", "p", JSON.createObjectNode().put("itemId", "spare"))).isEmpty();
        // The upgrade widens and strengthens the blast.
        var grant = JSON.createObjectNode(); grant.putObject("ranks").put("GRENADE_POWER", 5);
        runtime.progressionRequest("a", "p", "progressionDebugGrant", grant);
        assertThat(progress("p").stats().grenades()).isEqualTo(4);
        enemy("wide", 1000, 20);
        assertThat(runtime.applyGrenadeThrow("a", "p", grenade("g4", 0))).isTrue();
        runtime.applyGrenadeExplode("a", "p", grenade("g4", 10));
        assertThat(enemyHp("wide")).isEqualTo(1000 - 562.5 * (1 - .6 * 10 / 10.5));
        // Death restores the starting pouch.
        runtime.requestPlayerDeath("a", "p");
        assertThat(progress("p").stats().grenades()).isEqualTo(PlayerProgression.BASE_GRENADES);
    }
    void grant(String id, int rank) {
        var grant = JSON.createObjectNode(); grant.putObject("ranks").put(id, rank);
        runtime.progressionRequest("a", "p", "progressionDebugGrant", grant);
    }
    @Test void sniperMasteryRaisesDamageAndWidensTheWeakPoint() throws Exception {
        grant("ULT_SNIPER", 1);
        enemy("target", 100000, 10);
        // 0.45 above the weak point centre: outside the base 0.33 radius, inside the mastered 0.528.
        double aim = 500 + DedicatedRoomRuntime.WEAK_POINT_HEIGHT + .45;
        var miss = forwardShot(1, "target"); miss.withObject("/origin").put("y", aim);
        assertThat(runtime.applyWeaponFire("a", "p", miss)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "p", miss).orElseThrow().damage()).isEqualTo(450);
        grant("MASTER_SNIPER", 3);
        assertThat(progress("p").stats().weakPointScale()).isEqualTo(1.6);
        now.addAndGet(2000); player("p");
        var hit = forwardShot(2, "target"); hit.withObject("/origin").put("y", aim);
        assertThat(runtime.applyWeaponFire("a", "p", hit)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "p", hit).orElseThrow().damage())
                .isCloseTo(450 * 1.3 * DedicatedRoomRuntime.WEAK_POINT_MULTIPLIER, org.assertj.core.data.Offset.offset(1e-6));
    }
    @Test void grantPanelFlowShowsTheHeldWeaponMasteryInTheReturnedState() throws Exception {
        // Exactly what the dev panel sends: every capstone in one message, then the mastery of the weapon in hand.
        var equip = JSON.createObjectNode(); var capstones = equip.putObject("ranks");
        for (String id : List.of("ULT_LASER", "ULT_GATLING", "ULT_RPG", "ULT_SNIPER", "ULT_KATANA")) capstones.put(id, id.equals("ULT_LASER") ? 1 : 0);
        var equipped = runtime.progressionRequest("a", "p", "progressionDebugGrant", equip).orElseThrow();
        assertThat(equipped.result()).isEqualTo("OK");
        assertThat(equipped.state().stats().secondaryWeapon()).isEqualTo("LASER");
        var mastery = JSON.createObjectNode(); mastery.putObject("ranks").put("MASTER_LASER", 1);
        var mastered = runtime.progressionRequest("a", "p", "progressionDebugGrant", mastery).orElseThrow();
        assertThat(mastered.result()).isEqualTo("OK");
        assertThat(mastered.state().upgradeRanks()).containsEntry("ULT_LASER", 1).containsEntry("MASTER_LASER", 1);
        assertThat(mastered.state().revision()).isGreaterThan(equipped.state().revision());
        // The wire form the client reads.
        String wire = JSON.writeValueAsString(mastered.state());
        assertThat(wire).contains("\"MASTER_LASER\":1").contains("\"secondaryWeapon\":\"LASER\"");
    }
    @Test void weaponMasteryStrengthensOnlyItsOwnWeapon() throws Exception {
        grant("ULT_RPG", 1); grant("MASTER_RPG", 3); grant("MASTER_KATANA", 3); // the katana line is inert here
        enemy("front", 2000, 10); enemy("wide", 2000, 21);
        var shot = forwardShot(1, "front");
        assertThat(runtime.applyWeaponFire("a", "p", shot)).isTrue();
        double blast = 230 * 1.15, radius = 9 * 1.3;
        assertThat(enemyHp("front")).isCloseTo(2000 - blast - 230 * 1.15, org.assertj.core.data.Offset.offset(1e-6));
        // 11 m from the blast: outside the base 9 m, inside the mastered 11.7 m.
        assertThat(enemyHp("wide")).isCloseTo(2000 - blast * (1 - .6 * 11 / radius), org.assertj.core.data.Offset.offset(1e-6));
    }
    @Test void masteredKatanaReachesFartherAndShieldsTheDash() throws Exception {
        grant("ULT_KATANA", 1); grant("MASTER_KATANA", 3); grant("QUICK_RELOAD", 5);
        now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS); player("p");
        // 15.4 m * 1.24 = 19.1 m of dash plus the 3 m blade: 21 m is in reach now, and was not before.
        enemy("far", 1000, 21); enemy("contact", 100000, .5);
        assertThat(runtime.applyWeaponFire("a", "p", forwardShot(1, "far"))).isTrue();
        assertThat(enemyHp("far")).isCloseTo(1000 - 320 * 1.45, org.assertj.core.data.Offset.offset(1e-6));
        runtime.tickEnemyMovement("a");
        assertThat(health().get("p")).isEqualTo(100); // touched during the dash window
        now.addAndGet(PlayerProgression.KATANA_DASH_MS + PlayerProgression.KATANA_MASTER_INVULNERABLE_MS + 1000); player("p");
        runtime.tickEnemyMovement("a");
        assertThat(health().get("p")).isLessThan(100);
        // Quick reload shortens the reuse time: 1500 ms * .6, where the base interval would still refuse.
        assertThat(progress("p").secondaryStats().intervalMs()).isCloseTo(900, org.assertj.core.data.Offset.offset(1e-9));
    }
    /** A second player standing level with the shooter, far enough along +z to be outside melee reach. */
    void rival(String id, double z) {
        runtime.apply("a", id, new DedicatedNetworkMessage("transform", transform(0, 500, z), id));
    }
    com.fasterxml.jackson.databind.node.ObjectNode playerShot(long id, String target, String weapon) {
        var shot = shot(id, target, weapon); shot.put("targetKind", "player");
        shot.withObject("/direction").put("y", 0).put("z", 1);
        shot.withObject("/hitDirection").put("y", 0).put("z", 1);
        return shot;
    }
    @Test void sniperDoublesOnAPlayersHeadOnly() throws Exception {
        rival("q", 10);
        now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS); player("p"); rival("q", 10);
        grant("ULT_SNIPER", 1);
        var body = playerShot(1, "q", "PISTOL");
        assertThat(runtime.applyWeaponFire("a", "p", body)).isTrue();
        var bodyHit = runtime.applyHitscanCandidate("a", "p", body).orElseThrow();
        assertThat(bodyHit.damage()).isEqualTo(50);
        assertThat(bodyHit.weakPoint()).isFalse();
        health().put("q", 100.0);
        now.addAndGet(3000); player("p"); rival("q", 10);
        var head = playerShot(2, "q", "PISTOL");
        head.withObject("/origin").put("y", 500.65);
        assertThat(runtime.applyWeaponFire("a", "p", head)).isTrue();
        var headHit = runtime.applyHitscanCandidate("a", "p", head).orElseThrow();
        assertThat(headHit.damage()).isEqualTo(100);
        assertThat(headHit.killed()).isTrue();
        assertThat(headHit.weakPoint()).isTrue();
    }
    @Test void sniperMasteryPiercesPlayerArmor() throws Exception {
        rival("q", 10);
        now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS); player("p"); rival("q", 10);
        progress("q").debugSetRank("ARMOR", 5);
        grant("ULT_SNIPER", 1);
        var plain = playerShot(1, "q", "PISTOL");
        assertThat(runtime.applyWeaponFire("a", "p", plain)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "p", plain).orElseThrow().damage())
                .isCloseTo(50 * .7, org.assertj.core.data.Offset.offset(1e-9));
        grant("MASTER_SNIPER", 3);
        health().put("q", 100.0);
        now.addAndGet(3000); player("p"); rival("q", 10);
        var pierced = playerShot(2, "q", "PISTOL");
        assertThat(runtime.applyWeaponFire("a", "p", pierced)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "p", pierced).orElseThrow().damage())
                .isCloseTo(50 * 1.3, org.assertj.core.data.Offset.offset(1e-9));
    }
    @Test void hitscanFeedbackUsesTheRecordedShotOriginDespiteLaterMovement() throws Exception {
        rival("q", 10);
        now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS); player("p"); rival("q", 10);
        var shot = playerShot(1, "q", "RIFLE");
        assertThat(runtime.applyWeaponFire("a", "p", shot)).isTrue();
        runtime.apply("a", "p", new DedicatedNetworkMessage("transform", transform(2, 500, 0), "p"));
        assertThat(runtime.applyHitscanCandidate("a", "p", shot).orElseThrow().accepted()).isTrue();
        assertThat(runtime.drainContactDamage("a")).singleElement().satisfies(event -> {
            assertThat(event.playerId()).isEqualTo("q");
            assertThat(event.sourcePosition()).isEqualTo(new Position(0, 500, 0));
            assertThat(event.damageKind()).isEqualTo(DamageKind.HITSCAN);
            assertThat(event.damage()).isEqualTo(9);
            var wire = JSON.valueToTree(event);
            assertThat(wire.path("sourcePosition").path("y").asDouble()).isEqualTo(500);
            assertThat(wire.path("damageKind").asText()).isEqualTo("HITSCAN");
        });
        assertThat(runtime.applyHitscanCandidate("a", "p", shot).orElseThrow().accepted()).isFalse();
        assertThat(runtime.drainContactDamage("a")).isEmpty();
    }

    @Test void hitscanCannotDamagePlayerOnAnotherPlanet() throws Exception {
        var snowTransform = transform(0, 500, 10).put("scene", "SNOW");
        runtime.apply("a", "q", new DedicatedNetworkMessage("transform", snowTransform, "q"));
        now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS);
        player("p");
        runtime.apply("a", "q", new DedicatedNetworkMessage("transform", snowTransform, "q"));
        var shot = playerShot(1, "q", "RIFLE");
        assertThat(runtime.applyWeaponFire("a", "p", shot)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "p", shot).orElseThrow().accepted()).isFalse();
        assertThat(health().get("q")).isEqualTo(100);
    }

    @Test void environmentalDeathAndRespawnHaveNoDirectionalSource() {
        runtime.requestPlayerDeath("a", "p");
        assertThat(runtime.drainContactDamage("a")).singleElement().satisfies(event -> {
            assertThat(event.sourcePosition()).isNull();
            assertThat(event.damageKind()).isEqualTo(DamageKind.ENVIRONMENT);
            assertThat(event.hp()).isZero();
        });
        now.addAndGet(1000);
        var respawn = runtime.requestPlayerRespawn("a", "p").orElseThrow();
        assertThat(respawn.damage()).isZero();
        assertThat(respawn.sourcePosition()).isNull();
        assertThat(respawn.damageKind()).isNull();
        var legacy = new ContactDamageEvent("p", 10, 90, 100, 1, "killer");
        assertThat(legacy.killerId()).isEqualTo("killer");
        assertThat(legacy.sourcePosition()).isNull();
        assertThat(legacy.damageKind()).isNull();
    }

    @Test void damageUpgradesCountAgainstPlayersAndVitalityOutgrowsThem() throws Exception {
        rival("q", 10);
        now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS); player("p"); rival("q", 10);
        var base = playerShot(1, "q", "RIFLE");
        assertThat(runtime.applyWeaponFire("a", "p", base)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "p", base).orElseThrow().damage()).isEqualTo(9);
        grant("RIFLE_POWER", 5);
        now.addAndGet(1000); player("p"); rival("q", 10);
        var upgraded = playerShot(2, "q", "RIFLE");
        assertThat(runtime.applyWeaponFire("a", "p", upgraded)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "p", upgraded).orElseThrow().damage()).isEqualTo(9 * 1.75);
        // Full vitality (300) outlasts a full rifle (15.75) for longer than base health outlasts a base rifle.
        assertThat(300 / (9 * 1.75)).isGreaterThan(100 / 9.0);
        grant("ULT_SNIPER", 1); grant("MASTER_SNIPER", 3);
        now.addAndGet(2000); player("p"); rival("q", 10);
        var sniper = playerShot(3, "q", "PISTOL");
        health().put("q", 300.0);
        assertThat(runtime.applyWeaponFire("a", "p", sniper)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "p", sniper).orElseThrow().damage())
                .isCloseTo(50 * 1.3, org.assertj.core.data.Offset.offset(1e-9));
    }
    @Test void katanaCutsBleedEnemiesAndPlayersForFourTicks() throws Exception {
        rival("q", 8);
        now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS); player("p"); rival("q", 8);
        grant("ULT_KATANA", 1);
        enemy("cut", 1000, 5); enemy("frail", 330, 12);
        health().put("q", 300.0);
        assertThat(runtime.applyWeaponFire("a", "p", forwardShot(1, "none"))).isTrue();
        assertThat(enemyHp("cut")).isEqualTo(680);
        assertThat(health().get("q")).isEqualTo(265);
        assertThat(runtime.drainContactDamage("a")).singleElement().satisfies(event -> {
            assertThat(event.sourcePosition()).isEqualTo(new Position(0, 500, 0));
            assertThat(event.damageKind()).isEqualTo(DamageKind.MELEE);
        });
        runtime.tickProgression("a"); // no tick is due yet
        assertThat(enemyHp("cut")).isEqualTo(680);
        for (int tick = 1; tick <= 6; tick++) {
            now.addAndGet(DedicatedRoomRuntime.KATANA_BLEED_INTERVAL_MS); player("p"); rival("q", 8);
            runtime.tickProgression("a");
            int applied = Math.min(tick, DedicatedRoomRuntime.KATANA_BLEED_TICKS);
            assertThat(enemyHp("cut")).isEqualTo(680 - 15 * applied);
            assertThat(health().get("q")).isEqualTo(265 - 7.5 * applied);
            var events = runtime.drainContactDamage("a");
            assertThat(events).hasSize(tick <= DedicatedRoomRuntime.KATANA_BLEED_TICKS ? 1 : 0);
            assertThat(events).allSatisfy(event -> {
                assertThat(event.sourcePosition()).isNull();
                assertThat(event.damageKind()).isEqualTo(DamageKind.BLEED);
            });
        }
        // The bleed finishes an enemy the cut left barely alive, and it dies only once.
        assertThat(runtime.drainEnemyDeaths("a")).singleElement().matches(death -> death.id().equals("frail"));
    }
    @Test void grenadeBlastHurtsPlayersInTheOpenAndIsStoppedByCover() throws Exception {
        rival("q", 10); rival("covered", 14);
        now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS); player("p"); rival("q", 10); rival("covered", 14);
        // A wall between the blast and the second rival.
        runtime.setTerrain(new CombatCollisionWorld(List.of(new float[] {-20,480,12, 20,480,12, 0,530,12})));
        assertThat(runtime.applyGrenadeThrow("a", "p", grenade("g", 0))).isTrue();
        runtime.applyGrenadeExplode("a", "p", grenade("g", 10));
        assertThat(health().get("q")).isEqualTo(100 - PvpBalance.GRENADE_MAX_DAMAGE * .5);
        assertThat(runtime.drainContactDamage("a")).singleElement().satisfies(event -> {
            assertThat(event.sourcePosition()).isEqualTo(new Position(0, 500, 10));
            assertThat(event.damageKind()).isEqualTo(DamageKind.EXPLOSION);
        });
        assertThat(health().get("covered")).isEqualTo(100);
        assertThat(health().get("p")).isEqualTo(100); // 10 m away, outside the 7 m blast
        // The thrower is not spared when standing in it, and armor takes its share.
        grant("ARMOR", 5);
        assertThat(runtime.applyGrenadeThrow("a", "p", grenade("own", 0))).isTrue();
        runtime.applyGrenadeExplode("a", "p", grenade("own", 3.5));
        assertThat(health().get("p")).isCloseTo(100 - (75 + (15 - 75) * .5) * .7 * .5, org.assertj.core.data.Offset.offset(1e-6));
    }
    @Test void armorTakesAShareOfPlayerHitsAndStillAFlatPointFromEnemies() throws Exception {
        rival("q", 10);
        now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS); player("p"); rival("q", 10);
        var armor = JSON.createObjectNode(); armor.putObject("ranks").put("ARMOR", 5);
        runtime.progressionRequest("a", "q", "progressionDebugGrant", armor);
        assertThat(progress("q").stats().pvpDamageTaken()).isEqualTo(.5 * (1 - 5 * PvpBalance.ARMOR_REDUCTION_PER_RANK));
        var rifle = playerShot(1, "q", "RIFLE");
        assertThat(runtime.applyWeaponFire("a", "p", rifle)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "p", rifle).orElseThrow().damage())
                .isCloseTo(9 * .7, org.assertj.core.data.Offset.offset(1e-9));
        // A weak rapid weapon keeps the same share instead of being erased by a flat point.
        grant("ULT_LASER", 1);
        now.addAndGet(1000); player("p"); rival("q", 10);
        var laser = playerShot(2, "q", "PISTOL");
        assertThat(runtime.applyWeaponFire("a", "p", laser)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "p", laser).orElseThrow().damage())
                .isCloseTo(3 * .7, org.assertj.core.data.Offset.offset(1e-9));
        // Against enemies armor is unchanged: contact 12 minus 5.
        enemy("contact", 100, 10.3); health().put("q", 100.0);
        now.addAndGet(1000); player("p"); rival("q", 10); runtime.tickEnemyMovement("a");
        assertThat(health().get("q")).isEqualTo(93);
    }
    @Test void katanaAndRocketNowHurtPlayersButNeverTheirOwner() throws Exception {
        rival("q", 8); rival("far", 60);
        now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS); player("p"); rival("q", 8); rival("far", 60);
        grant("ULT_KATANA", 1);
        assertThat(runtime.applyWeaponFire("a", "p", forwardShot(1, "none"))).isTrue();
        assertThat(health().get("q")).isEqualTo(65);  // 35 from the sweep
        assertThat(health().get("far")).isEqualTo(100);
        assertThat(health().get("p")).isEqualTo(100);
        grant("ULT_RPG", 1); health().put("q", 100.0);
        now.addAndGet(3000); player("p"); rival("q", 8); rival("far", 60);
        runtime.drainContactDamage("a");
        // The rocket stops on the first player in its path and its blast falls off from there.
        assertThat(runtime.applyWeaponFire("a", "p", forwardShot(2, "none"))).isTrue();
        assertThat(health().get("q")).isEqualTo(40);  // 30 direct + 30 blast at the centre
        assertThat(runtime.drainContactDamage("a")).singleElement().satisfies(event -> {
            assertThat(event.sourcePosition()).isEqualTo(new Position(0, 500, 8));
            assertThat(event.damageKind()).isEqualTo(DamageKind.EXPLOSION);
        });
        assertThat(health().get("far")).isEqualTo(100);
        assertThat(health().get("p")).isEqualTo(100); // the blast 8 m away spares its owner
    }
    @Test void bossHuntsTheHighestLevelPlayerAndHandsTheHuntOn() throws Exception {
        Map<String, AtomicReference<EnemySnapshot>> enemies = field(runtime, "a", "enemies");
        java.util.function.Supplier<List<EnemySnapshot>> bosses = () -> enemies.values().stream().map(AtomicReference::get)
                .filter(enemy -> enemy.type() == EnemyType.BOSS).toList();
        rival("q", 10);
        runtime.tickEnemies("a");
        assertThat(bosses.get()).isEmpty(); // nobody has reached the hunt level
        progress("q").addExperience(5000);
        assertThat(progress("q").level()).isGreaterThanOrEqualTo(DedicatedRoomRuntime.BOSS_MIN_LEVEL);
        now.addAndGet(500); player("p"); rival("q", 10); runtime.tickEnemies("a");
        assertThat(bosses.get()).hasSize(1);
        EnemySnapshot boss = bosses.get().getFirst();
        assertThat(boss.maxHp()).isEqualTo(100 * 4 * DedicatedRoomRuntime.BOSS_HP_MULTIPLIER
                * EnemyBalance.DEFAULT.hpMultiplier().at(progress("q").level()));
        assertThat((String) field(runtime, "a", "bossTargetId")).isEqualTo("q");
        // Only one boss at a time, and it is never culled as an idle straggler.
        now.addAndGet(500); player("p"); rival("q", 10); runtime.tickEnemies("a");
        assertThat(bosses.get()).hasSize(1);
        // It closes in on its quarry from outside aggro range.
        double before = Vec3.fromPosition(boss.position()).distanceTo(new Vec3(0, 500, 10));
        for (int i = 0; i < 20; i++) { now.addAndGet(50); player("p"); rival("q", 10); runtime.tickEnemyMovement("a"); }
        assertThat(Vec3.fromPosition(bosses.get().getFirst().position()).distanceTo(new Vec3(0, 500, 10))).isLessThan(before);
        // When the quarry dies its level resets, so with nobody left to hunt the boss leaves.
        runtime.requestPlayerDeath("a", "q");
        now.addAndGet(500); player("p"); runtime.tickEnemies("a");
        assertThat(bosses.get()).isEmpty();
    }
    @Test void rapidCapstoneFiresAtItsOwnCadence() throws Exception {
        PlayerProgressionTest.capstone(progress("p"), ULT_LASER);
        enemy("target", 10000, 10);
        int accepted = 0;
        for (int i = 1; i <= 40; i++) {
            now.addAndGet(50); player("p"); // 20 shots per second
            var shot = forwardShot(i, "target");
            if (runtime.applyWeaponFire("a", "p", shot) && runtime.applyHitscanCandidate("a", "p", shot).orElseThrow().accepted()) accepted++;
        }
        assertThat(accepted).isEqualTo(40);
        assertThat(enemyHp("target")).isCloseTo(10000 - 40 * 21.8, org.assertj.core.data.Offset.offset(1e-6));
    }
    @Test void debugGrantSetsRanksInOneRequestAndKeepsASingleCapstone() throws Exception {
        var grant = JSON.createObjectNode();
        var ranks = grant.putObject("ranks");
        for (var upgrade : PlayerProgression.Upgrade.values()) ranks.put(upgrade.name(), 99); // clamped per upgrade
        health().put("p", 50.0);
        assertThat(runtime.progressionRequest("a", "p", "progressionDebugGrant", grant).orElseThrow().result()).isEqualTo("OK");
        var state = progress("p").snapshot(0);
        assertThat(state.upgradeRanks()).containsEntry("SWIFT", 5).containsEntry("ULT_KATANA", 1)
                .doesNotContainKeys("ULT_LASER", "ULT_GATLING", "ULT_RPG", "ULT_SNIPER");
        assertThat(state.stats().secondaryWeapon()).isEqualTo("KATANA");
        assertThat(health().get("p")).isEqualTo(250); // the vitality gain heals like a normal pick
        ranks.removeAll(); ranks.put("VITALITY", 0).put("ULT_KATANA", 0);
        runtime.progressionRequest("a", "p", "progressionDebugGrant", grant);
        assertThat(progress("p").stats().maxHealth()).isEqualTo(100);
        assertThat(progress("p").stats().secondaryWeapon()).isEqualTo("PISTOL");
        ranks.removeAll(); ranks.put("NOT_AN_UPGRADE", 1);
        assertThat(runtime.progressionRequest("a", "p", "progressionDebugGrant", grant).orElseThrow().result()).isEqualTo("INVALID_CHOICE");
        // Granted experience goes through the real level-up path and opens an offer.
        assertThat(runtime.progressionRequest("a", "p", "progressionDebugGrant", JSON.createObjectNode().put("experience", 20))
                .orElseThrow().state().offer()).isNotNull();
    }
    @Test void debugLevelsUseRealOffersAndStopAtTheLevelCap() throws Exception {
        progress("p").addExperience(5);
        var state = runtime.progressionRequest("a", "p", "progressionDebugGrant", JSON.createObjectNode().put("levels", 1)).orElseThrow().state();
        assertThat(state.level()).isEqualTo(2);
        assertThat(state.experience()).isZero();
        assertThat(state.pendingChoices()).isEqualTo(1);
        assertThat(state.offer()).isNotNull();
        state = runtime.progressionRequest("a", "p", "progressionDebugGrant", JSON.createObjectNode().put("levels", 10)).orElseThrow().state();
        assertThat(state.level()).isEqualTo(12);
        assertThat(state.pendingChoices()).isEqualTo(11);
        state = runtime.progressionRequest("a", "p", "progressionDebugGrant", JSON.createObjectNode().put("levels", 99)).orElseThrow().state();
        assertThat(state.level()).isEqualTo(PlayerProgression.MAX_LEVEL);
    }

    @Test void debugInvulnerabilityBlocksRealHitsAndSpeedStacksWithoutChangingUpgradeRanks() throws Exception {
        rival("q", 10);
        now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS); player("p"); rival("q", 10);
        progress("q").debugSetRank("SWIFT", 2);
        var state = runtime.progressionRequest("a", "q", "progressionDebugGrant",
                JSON.createObjectNode().put("invulnerable", true).put("moveSpeedMultiplier", 3)).orElseThrow().state();
        assertThat(state.debug().invulnerable()).isTrue();
        assertThat(state.stats().moveSpeedMultiplier()).isCloseTo(1.16 * 3, org.assertj.core.data.Offset.offset(.00001));
        var shot = playerShot(1, "q", "RIFLE");
        assertThat(runtime.applyWeaponFire("a", "p", shot)).isTrue();
        runtime.applyHitscanCandidate("a", "p", shot);
        assertThat(health().get("q")).isEqualTo(100);
        runtime.progressionRequest("a", "q", "progressionDebugGrant", JSON.createObjectNode().put("invulnerable", false).put("moveSpeedMultiplier", 1));
        now.addAndGet(200); player("p"); rival("q", 10);
        shot = playerShot(2, "q", "RIFLE");
        assertThat(runtime.applyWeaponFire("a", "p", shot)).isTrue();
        runtime.applyHitscanCandidate("a", "p", shot);
        assertThat(health().get("q")).isEqualTo(91);
        assertThat(progress("q").rank(SWIFT)).isEqualTo(2);
        runtime.progressionRequest("a", "q", "progressionDebugGrant", JSON.createObjectNode().put("invulnerable", true).put("moveSpeedMultiplier", 4));
        runtime.requestPlayerDeath("a", "q"); // Explicit respawn still works while testing invulnerability.
        assertThat(health().get("q")).isZero();
        assertThat(progress("q").snapshot(now.get()).debug()).isEqualTo(new PlayerProgression.DebugSettings(false, 1));
    }

    @Test void invalidDebugSettingsCannotApplyLevelsOrPartiallyEnableInvulnerability() throws Exception {
        for (var invalid : List.of(
                JSON.createObjectNode().put("moveSpeedMultiplier", 11),
                JSON.createObjectNode().put("moveSpeedMultiplier", Double.NaN),
                JSON.createObjectNode().put("invulnerable", "yes"),
                JSON.createObjectNode().put("levels", 1.5),
                JSON.createObjectNode().put("levels", 100))) {
            invalid.put("experience", 20);
            assertThat(runtime.progressionRequest("a", "p", "progressionDebugGrant", invalid).orElseThrow().result()).isEqualTo("INVALID_CHOICE");
            assertThat(progress("p").snapshot(0).level()).isEqualTo(1);
            assertThat(progress("p").snapshot(0).debug()).isEqualTo(new PlayerProgression.DebugSettings(false, 1));
        }
    }

    // ---- Weapon paths ----
    void enemyAt(String id, double hp, double x, double z) throws Exception {
        Map<String, AtomicReference<EnemySnapshot>> enemies = field(runtime, "a", "enemies");
        enemies.put(id, new AtomicReference<>(new EnemySnapshot(id, new Position(x,500,z), Rotation.IDENTITY,hp,hp,false,0)));
    }
    static final org.assertj.core.data.Offset<Double> EPS = org.assertj.core.data.Offset.offset(1e-6);
    @Test void weaponPathsAreOfferedOnlyForTheHeldWeaponAndCloseEachOther() throws Exception {
        var p = progress("p");
        PlayerProgressionTest.capstone(p, ULT_LASER);
        p.debugSetRank("MASTER_LASER_FOCUS", 1);
        p.debugSetRank("MASTER_LASER_OVERLOAD", 2); // the panel swaps paths instead of stacking them
        assertThat(p.rank(MASTER_LASER_FOCUS)).isZero();
        assertThat(p.rank(MASTER_LASER_OVERLOAD)).isEqualTo(2);
        // Across many offers the rival path and the other weapons' paths never show up.
        for (int i = 0; i < 200; i++) {
            p.random = new Random(i);
            p.debugSetRank("MAGNET", 0); // re-rolls the offer
            p.addExperience(p.required());
            assertThat(p.snapshot(0).offer().options())
                    .doesNotContain("MASTER_LASER_FOCUS", "MASTER_GATLING_FRENZY", "MASTER_KATANA_WAVE");
        }
        assertThat(PlayerProgression.rival(MASTER_RPG_JUMP)).isEqualTo(MASTER_RPG_INFERNO);
        // A path left over from a swapped weapon does nothing.
        p.debugSetRank("ULT_GATLING", 1);
        assertThat(p.path(MASTER_LASER_OVERLOAD)).isZero();
    }
    @Test void overloadRampsTheLaserOverAnUnbrokenStream() throws Exception {
        var p = progress("p");
        p.debugSetRank("ULT_LASER", 1); p.debugSetRank("MASTER_LASER_OVERLOAD", 3);
        long t = 0;
        p.noteSecondaryShot(t);
        assertThat(p.laserOverloadFactor(t)).isEqualTo(1);
        for (; t <= 2000; t += 50) p.noteSecondaryShot(t);
        assertThat(p.laserOverloadFactor(t - 50)).isCloseTo(1.75, EPS);
        // A pause breaks the stream and the ramp starts over.
        p.noteSecondaryShot(t + 1000);
        assertThat(p.laserOverloadFactor(t + 1000)).isEqualTo(1);
    }
    @Test void focusBeamStrikesTheTargetInItsConeAndIgnoresClientHits() throws Exception {
        grant("ULT_LASER", 1); grant("MASTER_LASER_FOCUS", 3); // 10 degree cone
        enemyAt("off", 1000, 1, 10); // about 5.7 degrees off the aim
        enemyAt("wide", 1000, 5, 10); // about 27 degrees off
        var shot = forwardShot(1, "off");
        assertThat(runtime.applyWeaponFire("a", "p", shot)).isTrue();
        assertThat(enemyHp("off")).isCloseTo(1000 - 21.8 * 1.15, EPS);
        assertThat(enemyHp("wide")).isEqualTo(1000);
        assertThat(runtime.applyHitscanCandidate("a", "p", shot).orElseThrow().accepted()).isFalse();
    }
    @Test void incendiaryRoundsHitHarderAndLeaveABurn() throws Exception {
        grant("ULT_GATLING", 1); grant("MASTER_GATLING_INCENDIARY", 3);
        enemy("target", 1000, 10);
        var shot = forwardShot(1, "target");
        assertThat(runtime.applyWeaponFire("a", "p", shot)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "p", shot).orElseThrow().damage()).isCloseTo(36 * 1.24, EPS);
        double afterHit = enemyHp("target");
        for (int tick = 1; tick <= 4; tick++) {
            now.addAndGet(DedicatedRoomRuntime.KATANA_BLEED_INTERVAL_MS); player("p");
            runtime.tickProgression("a");
        }
        assertThat(enemyHp("target")).isCloseTo(afterHit - 12 * DedicatedRoomRuntime.INCENDIARY_BURN_TICKS, EPS);
    }
    @Test void frenzyStartsWhenTheGatlingOverheatsAndBurnsTheSurroundings() throws Exception {
        grant("ULT_GATLING", 1); grant("MASTER_GATLING_FRENZY", 3);
        var p = progress("p");
        enemy("close", 10000, 3); enemy("far", 10000, 9);
        boolean started = false;
        int shots = 0;
        while (!started && shots < 100) { started = p.noteSecondaryShot(now.get()); shots++; now.addAndGet(55); }
        assertThat(started).isTrue();
        assertThat(shots).isEqualTo(63);
        player("p");
        runtime.tickProgression("a");
        assertThat(enemyHp("close")).isCloseTo(10000 - PlayerProgression.frenzyDps(3) * PlayerProgression.FRENZY_TICK_MS / 1000.0, EPS);
        assertThat(enemyHp("far")).isEqualTo(10000);
        assertThat(runtime.drainSkills("a")).anyMatch(skill -> skill.skillId().equals("FRENZY"));
        // It ends on time.
        now.addAndGet(PlayerProgression.frenzyDurationMs(3)); player("p");
        double before = enemyHp("close");
        runtime.tickProgression("a");
        assertThat(enemyHp("close")).isEqualTo(before);
    }
    @Test void infernoRocketLeavesABurningPatch() throws Exception {
        grant("ULT_RPG", 1); grant("MASTER_RPG_INFERNO", 2);
        enemy("front", 100000, 10);
        assertThat(runtime.applyWeaponFire("a", "p", forwardShot(1, "front"))).isTrue();
        assertThat(runtime.drainSkills("a")).anyMatch(skill -> skill.skillId().equals("INFERNO"));
        double afterBlast = enemyHp("front");
        runtime.tickProgression("a");
        assertThat(enemyHp("front")).isCloseTo(afterBlast - PlayerProgression.infernoDps(2) * .25, EPS);
        now.addAndGet(PlayerProgression.infernoDurationMs(2)); player("p");
        double before = enemyHp("front");
        runtime.tickProgression("a");
        assertThat(enemyHp("front")).isEqualTo(before);
    }
    @Test void rocketJumpBlastsAroundTheJumperWithoutHurtingThemAndCoolsDown() throws Exception {
        now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS); player("p");
        grant("ULT_RPG", 1);
        var jump = JSON.createObjectNode().put("skill", "ROCKET_JUMP");
        assertThat(runtime.progressionRequest("a", "p", "activeSkillRequest", jump).orElseThrow().result()).isEqualTo("NOT_READY");
        grant("MASTER_RPG_JUMP", 1);
        enemy("close", 1000, 0); enemy("out", 1000, 8);
        var result = runtime.progressionRequest("a", "p", "activeSkillRequest", jump).orElseThrow();
        assertThat(result.result()).isEqualTo("OK");
        assertThat(result.state().rocketJumpCooldownMs()).isEqualTo(PlayerProgression.rocketJumpCooldownMs(1));
        assertThat(enemyHp("close")).isEqualTo(1000 - PlayerProgression.rocketJumpDamage(1));
        assertThat(enemyHp("out")).isEqualTo(1000);
        assertThat(health().get("p")).isEqualTo(100);
        assertThat(runtime.progressionRequest("a", "p", "activeSkillRequest", jump).orElseThrow().result()).isEqualTo("NOT_READY");
    }
    @Test void quickReloadPathReportsWeakPointKillsAndPierceGoesThroughALine() throws Exception {
        grant("ULT_SNIPER", 1); grant("MASTER_SNIPER_RELOAD", 2);
        enemy("weak", 100, 10);
        var weak = forwardShot(1, "weak"); weak.withObject("/origin").put("y", 500 + DedicatedRoomRuntime.WEAK_POINT_HEIGHT);
        assertThat(runtime.applyWeaponFire("a", "p", weak)).isTrue();
        var result = runtime.applyHitscanCandidate("a", "p", weak).orElseThrow();
        assertThat(result.killed()).isTrue();
        assertThat(result.weakPoint()).isTrue();
        assertThat(progress("p").weakPointMultiplier()).isEqualTo(3.5);
        assertThat(progress("p").playerWeakPointMultiplier()).isEqualTo(2.5);
        // Switching to pierce drops the reload path.
        grant("MASTER_SNIPER_PIERCE", 2);
        assertThat(progress("p").rank(MASTER_SNIPER_RELOAD)).isZero();
        enemy("first", 5000, 10); enemy("second", 5000, 20); enemy("third", 5000, 30); enemy("fourth", 5000, 40);
        now.addAndGet(2000); player("p");
        var shot = forwardShot(2, "first"); shot.withObject("/origin").put("y", 499.4); // under the weak point
        assertThat(runtime.applyWeaponFire("a", "p", shot)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "p", shot).orElseThrow().damage()).isEqualTo(450);
        assertThat(enemyHp("second")).isCloseTo(5000 - 450 * .8, EPS);
        assertThat(enemyHp("third")).isCloseTo(5000 - 450 * .8, EPS);
        assertThat(enemyHp("fourth")).isEqualTo(5000);
    }
    @Test void gamblerCritsDoubleTheCutAndTheWaveRingsTheDashEnd() throws Exception {
        grant("ULT_KATANA", 1); grant("MASTER_KATANA_GAMBLER", 3);
        progress("p").random = new Random() { @Override public double nextDouble() { return 0; } };
        enemy("cut", 10000, 5);
        assertThat(runtime.applyWeaponFire("a", "p", forwardShot(1, "cut"))).isTrue();
        assertThat(enemyHp("cut")).isEqualTo(10000 - 320 * DedicatedRoomRuntime.KATANA_CRIT_MULTIPLIER);
        assertThat(runtime.drainSkills("a")).anyMatch(skill -> skill.skillId().equals("CRIT"));
        now.addAndGet(DedicatedRoomRuntime.KATANA_BLEED_INTERVAL_MS); player("p");
        double before = enemyHp("cut");
        runtime.tickProgression("a");
        assertThat(enemyHp("cut")).isEqualTo(before - DedicatedRoomRuntime.KATANA_BLEED_DAMAGE * 2);

        grant("MASTER_KATANA_WAVE", 1);
        assertThat(progress("p").rank(MASTER_KATANA_GAMBLER)).isZero();
        // The dash ends 15.4 m ahead; the wave reaches 7 m around that point, beside the dash path.
        enemyAt("beside", 1000, 6, 15.4);
        now.addAndGet(2000); player("p");
        assertThat(runtime.applyWeaponFire("a", "p", forwardShot(2, "none"))).isTrue();
        assertThat(enemyHp("beside")).isEqualTo(1000 - PlayerProgression.waveDamage(1));
        assertThat(runtime.drainSkills("a")).anyMatch(skill -> skill.skillId().equals("WAVE"));
    }
    // ---- Shield, kill rewards, grenade paths ----
    List<SkillEvent> skills(String id) {
        return runtime.drainSkills("a").stream().filter(skill -> skill.skillId().equals(id)).toList();
    }
    @Test void shieldSoaksAFixedAmountFollowsItsOwnerAndBreaks() throws Exception {
        rival("q", 10);
        now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS); player("p"); rival("q", 10);
        grant("SHIELD", 1); // holds 90
        assertThat(runtime.progressionRequest("a", "p", "activeSkillRequest", JSON.createObjectNode()).orElseThrow().result()).isEqualTo("OK");
        var start = skills("SHIELD");
        assertThat(start).singleElement().satisfies(event -> {
            assertThat(event.targets().getFirst().y()).isEqualTo(90);
            assertThat(event.targets().getFirst().x()).isEqualTo(PlayerProgression.SHIELD_DURATION_MS);
        });
        // Two 80-damage hits through the shared player damage path: the first is soaked whole,
        // the second breaks the bubble and 70 gets through.
        health().put("p", 100.0);
        Map<String, PlayerProgression> states = field(runtime, "a", "progression");
        var damage = DedicatedRoomRuntime.class.getDeclaredMethod("damagePlayer",
                Class.forName("com.example.planet_server.dedicated.DedicatedRoomRuntime$RoomState"), String.class, double.class);
        damage.setAccessible(true);
        Object room = roomState();
        assertThat((double) damage.invoke(runtime, room, "p", 80.0)).isZero();
        assertThat(skills("SHIELD_HIT")).singleElement().satisfies(event -> assertThat(event.targets().getFirst().y()).isEqualTo(10));
        assertThat((double) damage.invoke(runtime, room, "p", 80.0)).isEqualTo(70);
        assertThat(skills("SHIELD_BREAK")).hasSize(1);
        assertThat(health().get("p")).isEqualTo(30);
        assertThat(states.get("p").shieldUp(now.get())).isFalse();
    }
    Object roomState() throws Exception {
        var rooms = DedicatedRoomRuntime.class.getDeclaredField("rooms"); rooms.setAccessible(true);
        return ((Map<?, ?>) rooms.get(runtime)).get("a");
    }
    @Test void killsHealAndStackSpeedForTheKiller() throws Exception {
        grant("KILL_HEAL", 2); grant("KILL_RUSH", 1); // +6 per kill, at most 4 stacks
        health().put("p", 50.0);
        for (int i = 0; i < 6; i++) {
            enemy("e" + i, 1, 3);
            var shot = forwardShot(10 + i, "e" + i); shot.put("weaponId", "RIFLE");
            now.addAndGet(500); player("p");
            assertThat(runtime.applyWeaponFire("a", "p", shot)).isTrue();
            assertThat(runtime.applyHitscanCandidate("a", "p", shot).orElseThrow().killed()).isTrue();
        }
        assertThat(health().get("p")).isEqualTo(50 + 6 * PlayerProgression.killHeal(2));
        List<SkillEvent> rush = skills("RUSH");
        assertThat(rush).hasSize(6);
        assertThat(rush.getLast().targets().getFirst().x()).isEqualTo(PlayerProgression.maxRushStacks(1));
        // A lapse starts the count over.
        now.addAndGet(PlayerProgression.RUSH_DURATION_MS + 1);
        assertThat(progress("p").noteKillRush(now.get())).isEqualTo(1);
    }
    @Test void grenadePathsAreExclusiveAndEachAddsItsEffect() throws Exception {
        var p = progress("p");
        p.debugSetRank("GRENADE_FROST", 2);
        p.debugSetRank("GRENADE_FLASH", 1);
        assertThat(p.rank(PlayerProgression.Upgrade.GRENADE_FROST)).isZero();
        assertThat(p.grenadePath()).isEqualTo(PlayerProgression.Upgrade.GRENADE_FLASH);
        for (int i = 0; i < 100; i++) {
            p.random = new Random(i);
            p.addExperience(p.required());
            assertThat(p.snapshot(0).offer().options()).doesNotContain("GRENADE_FIRE", "GRENADE_FROST", "GRENADE_BLAST");
        }
        Map<String, Long> stunned = field(runtime, "a", "stunnedUntil");
        Map<String, ?> slows = field(runtime, "a", "slows"), launches = field(runtime, "a", "launches");
        // Flash: enemies in the blast are stunned, and players hear the blind.
        enemy("near", 100000, 12);
        assertThat(runtime.applyGrenadeThrow("a", "p", grenade("g1", 0))).isTrue();
        runtime.applyGrenadeExplode("a", "p", grenade("g1", 10));
        assertThat(stunned.get("near")).isEqualTo(now.get() + PlayerProgression.grenadeFlashMs(1));
        assertThat(skills("GRENADE_FLASH")).hasSize(1);
        // Frost slows.
        grant("GRENADE_FROST", 3);
        assertThat(runtime.applyGrenadeThrow("a", "p", grenade("g2", 0))).isTrue();
        runtime.applyGrenadeExplode("a", "p", grenade("g2", 10));
        assertThat(slows).containsKey("near");
        // Blast throws enemies up and away.
        grant("GRENADE_BLAST", 1);
        progress("p").refillGrenades();
        assertThat(runtime.applyGrenadeThrow("a", "p", grenade("g3", 0))).isTrue();
        runtime.applyGrenadeExplode("a", "p", grenade("g3", 10));
        assertThat(launches).containsKey("near");
        assertThat(skills("GRENADE_BLAST")).singleElement().satisfies(event ->
                assertThat(event.targets().getFirst().y()).isEqualTo(PlayerProgression.grenadeBlastImpulse(1)));
        // Fire leaves a burning patch that keeps hurting.
        grant("GRENADE_FIRE", 1);
        progress("p").refillGrenades();
        assertThat(runtime.applyGrenadeThrow("a", "p", grenade("g4", 0))).isTrue();
        runtime.applyGrenadeExplode("a", "p", grenade("g4", 10));
        double afterBlast = enemyHp("near");
        now.addAndGet(300); player("p");
        runtime.tickProgression("a");
        assertThat(enemyHp("near")).isLessThan(afterBlast);
    }
}

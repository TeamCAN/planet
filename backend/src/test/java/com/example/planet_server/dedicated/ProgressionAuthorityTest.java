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
        assertThat(p.pendingChoices() + q.pendingChoices()).isEqualTo(1);
        assertThat(p.experience() + q.experience()).isEqualTo(20);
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
        assertThat(health().get("p")).isEqualTo(70);
        assertThat(runtime.progressionRequest("a", "p", "progressionSelectRequest", request).orElseThrow().result()).isEqualTo("STALE_OFFER");
        assertThat(health().get("p")).isEqualTo(70);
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
}

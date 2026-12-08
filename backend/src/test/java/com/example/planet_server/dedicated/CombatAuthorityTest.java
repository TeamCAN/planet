package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;
import java.lang.reflect.Field;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.Test;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.*;

class CombatAuthorityTest {
    static final ObjectMapper JSON = new ObjectMapper();
    final AtomicLong now = new AtomicLong(10000);
    final DedicatedRoomRuntime runtime = new DedicatedRoomRuntime(now::get);

    static ObjectNode transform(double x, double y, double z) {
        ObjectNode data = JSON.createObjectNode().put("scene", "EMBER_PLANET");
        data.putObject("position").put("x", x).put("y", y).put("z", z);
        data.putObject("rotation").put("x", 0).put("y", 0).put("z", 0).put("w", 1);
        return data;
    }
    static ObjectNode shot(long id, String target, String weapon) {
        ObjectNode data = JSON.createObjectNode().put("shotId", Long.toString(id)).put("targetKind", "enemy")
                .put("targetId", target).put("weaponId", weapon).put("damage", 999999);
        data.putObject("hitDirection").put("x", 0).put("y", 1).put("z", 0);
        data.putObject("direction").put("x", 0).put("y", 1).put("z", 0);
        data.putObject("origin").put("x", 0).put("y", 500).put("z", 0);
        return data;
    }
    static void setField(DedicatedRoomRuntime runtime, String room, String name, Object value) throws Exception {
        Field rooms = DedicatedRoomRuntime.class.getDeclaredField("rooms"); rooms.setAccessible(true);
        Object state = ((Map<?, ?>) rooms.get(runtime)).get(room);
        Field field = state.getClass().getDeclaredField(name); field.setAccessible(true);
        field.set(state, value);
    }
    void player(String room, String player) {
        runtime.apply(room, player, new DedicatedNetworkMessage("transform", transform(0, 500, 0), "forged"));
    }
    @SuppressWarnings("unchecked")
    static <T> T field(DedicatedRoomRuntime runtime, String room, String name) throws Exception {
        Field rooms = DedicatedRoomRuntime.class.getDeclaredField("rooms"); rooms.setAccessible(true);
        Object state = ((Map<?, ?>) rooms.get(runtime)).get(room);
        Field field = state.getClass().getDeclaredField(name); field.setAccessible(true);
        return (T) field.get(state);
    }
    void enemy(String room, String id, double hp) throws Exception {
        Map<String, AtomicReference<EnemySnapshot>> enemies = field(runtime, room, "enemies");
        enemies.put(id, new AtomicReference<>(new EnemySnapshot(id, new Position(0, 510, 0), Rotation.IDENTITY, hp, hp, false, 3.2)));
    }

    @SuppressWarnings("unchecked")
    static Map<String, Integer> playerKills(Map<String, Object> payload) {
        return (Map<String, Integer>) payload.get("playerKills");
    }

    ObjectNode lethalPlayerShot(String attacker, String victim, long id) throws Exception {
        now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS + 1);
        player("a", attacker);
        runtime.apply("a", victim, new DedicatedNetworkMessage("transform", transform(0, 510, 0), victim));
        Map<String, Double> health = field(runtime, "a", "playerHealth");
        health.put(victim, 1.0);
        ObjectNode shot = shot(id, victim, "RIFLE").put("targetKind", "player");
        assertThat(runtime.applyWeaponFire("a", attacker, shot)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", attacker, shot).orElseThrow().killed()).isTrue();
        return shot;
    }

    @Test void playerKillsAreAuthoritativeAndSyncedForExistingAndJoiningPlayers() throws Exception {
        runtime.createRoom("a"); runtime.createRoom("b");
        player("a", "killer"); player("a", "victim"); player("b", "elsewhere");
        assertThat(playerKills(runtime.drainWorldState("a"))).containsExactlyInAnyOrderEntriesOf(Map.of("killer", 0, "victim", 0));
        Map<String, Integer> kills = field(runtime, "a", "playerKills");
        kills.put("victim", 3);
        ObjectNode shot = lethalPlayerShot("killer", "victim", 1);
        var events = runtime.drainContactDamage("a");
        assertThat(events).hasSize(1);
        assertThat(events.getFirst().killerId()).isEqualTo("killer");
        assertThat(events.getFirst().playerId()).isEqualTo("victim");
        assertThat(playerKills(runtime.drainWorldState("a"))).containsExactlyInAnyOrderEntriesOf(Map.of("killer", 1, "victim", 0));
        assertThat(playerKills(runtime.initialSync("a"))).containsEntry("killer", 1).containsEntry("victim", 0);
        assertThat(playerKills(runtime.initialSync("b"))).containsExactlyEntriesOf(Map.of("elsewhere", 0));
        assertThat(runtime.applyHitscanCandidate("a", "killer", shot).orElseThrow().accepted()).isFalse();
        runtime.requestPlayerDeath("a", "victim");
        assertThat(runtime.drainContactDamage("a")).isEmpty();
        assertThat(runtime.drainWorldState("a")).isNull();
        runtime.requestPlayerDeath("a", "killer");
        assertThat(playerKills(runtime.drainWorldState("a"))).containsEntry("killer", 0);
        assertThat(runtime.drainContactDamage("a").getFirst().killerId()).isNull();
        now.addAndGet(1000);
        assertThat(runtime.requestPlayerRespawn("a", "killer")).isPresent();
        assertThat(playerKills(runtime.initialSync("a"))).containsEntry("killer", 0);
        runtime.removePlayer("a", "victim");
        assertThat(playerKills(runtime.drainWorldState("a"))).doesNotContainKey("victim");
        runtime.removeRoom("a"); runtime.createRoom("a");
        assertThat(playerKills(runtime.initialSync("a"))).isEmpty();
    }

    @Test void everyPvpDamageKindCreditsOnlyOneLethalTransitionAndSelfKillsDoNotScore() throws Exception {
        for (DamageKind kind : List.of(DamageKind.HITSCAN, DamageKind.MELEE, DamageKind.EXPLOSION, DamageKind.BLEED)) {
            runtime.createRoom("a"); player("a", "killer"); player("a", "victim");
            now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS + 1);
            Field rooms = DedicatedRoomRuntime.class.getDeclaredField("rooms"); rooms.setAccessible(true);
            Object room = ((Map<?, ?>) rooms.get(runtime)).get("a");
            var damage = DedicatedRoomRuntime.class.getDeclaredMethod("damagePlayerByPlayer",
                    room.getClass(), String.class, String.class, double.class, Vec3.class, DamageKind.class);
            damage.setAccessible(true);
            damage.invoke(runtime, room, "killer", "victim", 10000, null, kind);
            damage.invoke(runtime, room, "killer", "victim", 10000, null, kind);
            assertThat(playerKills(runtime.initialSync("a"))).containsEntry("killer", 1).containsEntry("victim", 0);
            assertThat(runtime.drainContactDamage("a")).singleElement().satisfies(event -> {
                assertThat(event.killerId()).isEqualTo("killer");
                assertThat(event.damageKind()).isEqualTo(kind);
            });
            damage.invoke(runtime, room, "killer", "killer", 10000, null, kind);
            assertThat(playerKills(runtime.initialSync("a"))).containsEntry("killer", 0);
            assertThat(runtime.drainContactDamage("a").getFirst().killerId()).isNull();
            runtime.removeRoom("a");
        }
    }

    @Test void closeShoulderCameraHitUsesRecordedRayAndRejectsChangedDirection() throws Exception {
        runtime.createRoom("a"); player("a", "p");
        Map<String, AtomicReference<EnemySnapshot>> enemies = field(runtime, "a", "enemies");
        enemies.put("e", new AtomicReference<>(new EnemySnapshot("e", new Position(0,500,1),
                Rotation.IDENTITY,100,100,false,3.2)));
        ObjectNode shot = shot(1, "e", "RIFLE");
        shot.withObject("/origin").put("x",1).put("y",501).put("z",-3);
        shot.withObject("/direction").put("x",-1).put("y",-1).put("z",4);
        shot.withObject("/hitDirection").put("x",-1).put("y",-1).put("z",4);
        assertThat(runtime.applyWeaponFire("a", "p", shot)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "p", shot).orElseThrow().accepted()).isTrue();
        now.addAndGet(120);
        shot.put("shotId", "2");
        assertThat(runtime.applyWeaponFire("a", "p", shot)).isTrue();
        shot.withObject("/hitDirection").put("x",1).put("y",0).put("z",0);
        assertThat(runtime.applyHitscanCandidate("a", "p", shot).orElseThrow().accepted()).isFalse();
    }

    @Test void acceptedFireIsRequiredAndEachShotCanDamageOnlyOnce() throws Exception {
        runtime.createRoom("a"); player("a", "p"); enemy("a", "enemy", 100);
        ObjectNode shot = shot(1, "enemy", "RIFLE");
        assertThat(runtime.applyHitscanCandidate("a", "p", shot).orElseThrow().accepted()).isFalse();
        assertThat(runtime.applyWeaponFire("a", "p", shot)).isTrue();
        HitscanResult hit = runtime.applyHitscanCandidate("a", "p", shot).orElseThrow();
        assertThat(hit.accepted()).isTrue(); assertThat(hit.damage()).isEqualTo(25); assertThat(hit.hp()).isEqualTo(75);
        assertThat(runtime.applyHitscanCandidate("a", "p", shot).orElseThrow().accepted()).isFalse();
        now.addAndGet(3000); player("a", "p");
        assertThat(runtime.applyWeaponFire("a", "p", shot)).isFalse();
    }

    @Test void malformedStaleAndCrossRoomRequestsCannotHitOrPickUp() throws Exception {
        runtime.createRoom("a"); runtime.createRoom("b"); enemy("a", "enemy", 100); player("a", "p");
        ObjectNode shot = shot(1, "enemy", "RIFLE");
        runtime.applyWeaponFire("a", "p", shot);
        now.addAndGet(1000);
        assertThat(runtime.applyHitscanCandidate("a", "p", shot).orElseThrow().accepted()).isFalse();
        ObjectNode invalid = transform(0, 500, 0); invalid.withObject("/position").put("x", "0");
        runtime.apply("a", "p", new DedicatedNetworkMessage("transform", invalid, "p"));
        assertThat(runtime.applyWeaponFire("a", "p", shot(2, "enemy", "RIFLE"))).isFalse();
        player("b", "p"); ObjectNode other = shot(3, "enemy", "RIFLE"); runtime.applyWeaponFire("b", "p", other);
        assertThat(runtime.applyHitscanCandidate("b", "p", other).orElseThrow().accepted()).isFalse();
        Map<String, AtomicReference<ItemSnapshot>> items = field(runtime, "a", "items");
        items.put("item", new AtomicReference<>(new ItemSnapshot("item", "DUMMY_DROP", new Position(0, 500, 0), new Position(0, 1, 0), true)));
        ObjectNode pickup = JSON.createObjectNode().put("itemId", "item"); pickup.set("position", transform(0, 500, 0).get("position"));
        assertThat(runtime.applyItemPickupRequest("a", "p", pickup)).isEmpty();
        assertThat(runtime.applyItemPickupRequest("b", "p", pickup)).isEmpty();
        player("a", "p"); assertThat(runtime.applyItemPickupRequest("a", "p", pickup)).isPresent();
    }

    @Test void budgetsLimitBurstsAndWeaponSwitchingWithoutSleeping() {
        CombatBudget budget = new CombatBudget(now.get());
        assertThat(budget.fire("1", "RIFLE", now.get())).isTrue();
        assertThat(budget.fire("2", "RIFLE", now.get())).isTrue();
        assertThat(budget.fire("3", "PISTOL", now.get())).isFalse();
        now.addAndGet(112); assertThat(budget.fire("4", "RIFLE", now.get())).isTrue();
        for (int i = 0; i < 10; i++) assertThat(budget.candidate(now.get())).isTrue();
        assertThat(budget.candidate(now.get())).isFalse();
        for (int i = 0; i < 10; i++) assertThat(budget.pickup(now.get())).isTrue();
        assertThat(budget.pickup(now.get())).isFalse();
        now.addAndGet(100); assertThat(budget.pickup(now.get())).isTrue();
        now.addAndGet(2000); budget.refill(now.get()); assertThat(budget.retainedShots()).isZero();
    }

    @Test void concurrentLethalHitsAndMovementProduceOneKillAndOneDrop() throws Exception {
        runtime.createRoom("a"); enemy("a", "enemy", 25);
        for (int i = 0; i < 8; i++) { player("a", "p" + i); runtime.applyWeaponFire("a", "p" + i, shot(1, "enemy", "RIFLE")); }
        CountDownLatch start = new CountDownLatch(1);
        try (ExecutorService pool = Executors.newFixedThreadPool(9)) {
            List<Future<HitscanResult>> futures = new ArrayList<>();
            for (int i = 0; i < 8; i++) {
                String player = "p" + i;
                futures.add(pool.submit(() -> { start.await(); return runtime.applyHitscanCandidate("a", player, shot(1, "enemy", "RIFLE")).orElseThrow(); }));
            }
            Future<?> movement = pool.submit(() -> { start.await(); runtime.tickEnemyMovement("a"); return null; });
            start.countDown();
            int kills = 0, accepted = 0;
            for (var future : futures) { var hit = future.get(5, TimeUnit.SECONDS); if (hit.killed()) kills++; if (hit.accepted()) accepted++; }
            movement.get(5, TimeUnit.SECONDS);
            assertThat(kills).isEqualTo(1); assertThat(accepted).isEqualTo(1);
        }
        assertThat(runtime.drainEnemyDeaths("a")).hasSize(1);
        assertThat(runtime.drainItemState("a")).hasSize(1);
        assertThat((List<?>) runtime.initialSync("a").get("enemies")).isEmpty();
    }

    @Test void itemTtlAndCapAreServerOwnedAndLeaveReleasesPlayerRecords() throws Exception {
        runtime.createRoom("a"); player("a", "p");
        for (int i = 1; i <= 260; i++) {
            now.addAndGet(334); player("a", "p"); enemy("a", "e" + i, 25);
            ObjectNode shot = shot(i, "e" + i, "RIFLE"); runtime.applyWeaponFire("a", "p", shot);
            assertThat(runtime.applyHitscanCandidate("a", "p", shot).orElseThrow().killed()).isTrue();
        }
        assertThat((List<?>) runtime.initialSync("a").get("items")).hasSize(256);
        runtime.removePlayer("a", "p");
        assertThat(CombatAuthorityTest.<Map<?, ?>>field(runtime, "a", "budgets")).isEmpty();
        assertThat(CombatAuthorityTest.<Map<?, ?>>field(runtime, "a", "transformAt")).isEmpty();
        now.addAndGet(120000); runtime.tickEnemies("a");
        assertThat((List<?>) runtime.initialSync("a").get("items")).isEmpty();
    }

    @Test void removedRoomCannotBeResurrectedAndGenerationsChange() throws Exception {
        runtime.createRoom("a"); String generation = runtime.generation("a");
        Map<String, Object> first = runtime.envelope("a", runtime.initialSync("a"));
        Map<String, Object> second = runtime.envelope("a", Map.of());
        assertThat((long) second.get("sequence")).isGreaterThan((long) first.get("sequence"));
        for (int i = 0; i < 1000; i++) {
            runtime.createRoom("a"); player("a", "p"); runtime.tickEnemies("a"); runtime.removeRoom("a");
            runtime.tickEnemies("a"); runtime.tickEnemyMovement("a"); player("a", "p");
            assertThat(runtime.initialSync("a")).isEmpty();
            assertThat(runtime.applyHitscanCandidate("a", "p", shot(1, "enemy", "RIFLE"))).isEmpty();
        }
        assertThat(runtime.sessionIds()).isEmpty();
        runtime.createRoom("a"); assertThat(runtime.generation("a")).isNotEqualTo(generation);
    }

    @Test void roomDeletionRacesWithTicksAndRequestsWithoutRecreation() throws Exception {
        try (ExecutorService pool = Executors.newFixedThreadPool(3)) {
            for (int i = 0; i < 50; i++) {
                runtime.createRoom("race"); player("race", "p");
                CountDownLatch start = new CountDownLatch(1);
                var tick = pool.submit(() -> { start.await(); runtime.tickEnemies("race"); runtime.tickEnemyMovement("race"); return null; });
                var request = pool.submit(() -> { start.await(); runtime.applyHitscanCandidate("race", "p", shot(1, "enemy", "RIFLE")); return null; });
                var remove = pool.submit(() -> { start.await(); runtime.removeRoom("race"); return null; });
                start.countDown(); tick.get(5, TimeUnit.SECONDS); request.get(5, TimeUnit.SECONDS); remove.get(5, TimeUnit.SECONDS);
                assertThat(runtime.initialSync("race")).isEmpty();
            }
        }
    }
    @Test void spawnsWaitForAnActivePlayerInTheEnemyScene() {
        runtime.createRoom("a"); runtime.tickEnemies("a");
        assertThat((List<?>) runtime.initialSync("a").get("enemies")).isEmpty();
        ObjectNode pose = transform(500, 0, 0).put("scene", "SNOW_PLANET");
        runtime.apply("a", "p", new DedicatedNetworkMessage("transform", pose, "p"));
        runtime.tickEnemies("a");
        assertThat((List<?>) runtime.initialSync("a").get("enemies")).isEmpty();
        pose.put("scene", "EMBER_PLANET");
        runtime.apply("a", "p", new DedicatedNetworkMessage("transform", pose, "p"));
        runtime.tickEnemies("a");
        List<EnemySnapshot> enemies = runtime.drainEnemyState("a");
        assertThat(enemies).isNotEmpty();
        assertThat(enemies).allSatisfy(enemy -> assertThat(enemy.position().x()).isGreaterThan(490));
    }

    @Test void deadPlayersCannotPickUpAndRespawnClearsQueuedDeathDamage() throws Exception {
        runtime.createRoom("a"); player("a", "p");
        Map<String, AtomicReference<ItemSnapshot>> items = field(runtime, "a", "items");
        items.put("item", new AtomicReference<>(new ItemSnapshot("item", "DUMMY_DROP", new Position(0, 500, 0), new Position(0, 1, 0), true)));
        ObjectNode pickup = JSON.createObjectNode().put("itemId", "item");
        runtime.requestPlayerDeath("a", "p");
        assertThat(runtime.applyItemPickupRequest("a", "p", pickup)).isEmpty();
        assertThat(runtime.requestPlayerRespawn("a", "p")).isEmpty();
        now.addAndGet(1000);
        assertThat(runtime.requestPlayerRespawn("a", "p").orElseThrow().hp()).isEqualTo(100);
        assertThat(runtime.drainContactDamage("a")).isEmpty();
        assertThat(runtime.requestPlayerRespawn("a", "p")).isPresent();
        assertThat(runtime.applyItemPickupRequest("a", "p", pickup)).isEmpty();
        player("a", "p");
        assertThat(runtime.applyItemPickupRequest("a", "p", pickup)).isPresent();
    }

    @Test void deathBeforeFirstTransformCanRespawnOnEitherPlanet() {
        for (String planet : List.of("EMBER_PLANET", "SNOW")) {
            String room = "entry-" + planet;
            runtime.createRoom(room);
            runtime.requestPlayerDeath(room, "p");
            assertThat(runtime.initialSync(room).get("playerHealth")).as(planet)
                    .isEqualTo(Map.of("p", 0.0));
            assertThat(runtime.requestPlayerRespawn(room, "p")).isEmpty();
            now.addAndGet(1000);
            assertThat(runtime.requestPlayerRespawn(room, "p").orElseThrow().hp()).isEqualTo(100);
            runtime.apply(room, "p", new DedicatedNetworkMessage("transform",
                    transform(0, 500, 0).put("scene", planet), "p"));
            assertThat(runtime.initialSync(room).get("playerHealth")).isEqualTo(Map.of("p", 100.0));
        }
    }

    @SuppressWarnings("unchecked")
    static Map<String, Long> spawnProtection(Map<String, Object> payload) { return (Map<String, Long>) payload.get("spawnProtection"); }

    @Test void emberSpawnAndRespawnBlockDamageUntilProtectionExpires() throws Exception {
        runtime.createRoom("a"); player("a", "p");
        Map<String, AtomicReference<EnemySnapshot>> enemies = field(runtime, "a", "enemies");
        enemies.put("e", new AtomicReference<>(new EnemySnapshot("e", new Position(0, 500, 0), Rotation.IDENTITY, 100, 100, false, 0)));
        Map<String, Double> health = field(runtime, "a", "playerHealth");
        long protection = DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS;
        assertThat(spawnProtection(runtime.drainWorldState("a"))).containsEntry("p", protection);

        now.addAndGet(protection - 1); player("a", "p"); runtime.tickEnemyMovement("a");
        assertThat(health.get("p")).isEqualTo(100);
        assertThat(spawnProtection(runtime.initialSync("a"))).containsEntry("p", 1L);
        now.addAndGet(2000); player("a", "p"); runtime.tickEnemyMovement("a");
        assertThat(health.get("p")).isLessThan(100);
        assertThat(spawnProtection(runtime.initialSync("a"))).isEmpty();

        runtime.requestPlayerDeath("a", "p"); now.addAndGet(1000); runtime.drainWorldState("a");
        assertThat(runtime.requestPlayerRespawn("a", "p")).isPresent();
        assertThat(spawnProtection(runtime.drainWorldState("a"))).containsEntry("p", protection);
        now.addAndGet(protection - 1); player("a", "p"); runtime.tickEnemyMovement("a");
        assertThat(health.get("p")).isEqualTo(100);
        // Surrender must still work while protected.
        runtime.requestPlayerDeath("a", "p");
        assertThat(health.get("p")).isZero();
    }

    @Test void spawnProtectionIsLimitedToTheEmberScene() {
        runtime.createRoom("a");
        ObjectNode pose = transform(0, 500, 0).put("scene", "PLANET");
        runtime.apply("a", "p", new DedicatedNetworkMessage("transform", pose, "p"));
        assertThat(spawnProtection(runtime.drainWorldState("a"))).isEmpty();
        runtime.requestPlayerDeath("a", "p"); now.addAndGet(1000);
        assertThat(runtime.requestPlayerRespawn("a", "p")).isPresent();
        assertThat(spawnProtection(runtime.initialSync("a"))).isEmpty();
    }

    void playerAt(String player, double x, double y, double z) {
        runtime.apply("a", player, new DedicatedNetworkMessage("transform", transform(x, y, z), player));
    }
    static long enemiesNear(Map<String, AtomicReference<EnemySnapshot>> enemies, double x, double y, double z) {
        return enemies.values().stream().map(ref -> ref.get().position())
                .filter(p -> Math.sqrt(Math.pow(p.x() - x, 2) + Math.pow(p.y() - y, 2) + Math.pow(p.z() - z, 2))
                        <= EnemyBalance.DEFAULT.aggroRadius()).count();
    }

    @Test void eachPlayerFillsGraduallyToTheirOwnEnemyCap() throws Exception {
        runtime.setTerrain(new CombatCollisionWorld(List.of()));
        runtime.createRoom("a");
        Map<String, AtomicReference<EnemySnapshot>> enemies = field(runtime, "a", "enemies");
        int cap = EnemyBalance.DEFAULT.maxPerPlayerAt(1);
        for (int tick = 0; tick < cap + 4; tick++) {
            playerAt("north", 0, 500, 0); playerAt("south", 0, -500, 0);
            runtime.tickEnemies("a");
            int expected = Math.min(tick + 1, cap);
            assertThat(enemiesNear(enemies, 0, 500, 0)).isEqualTo(expected);
            assertThat(enemiesNear(enemies, 0, -500, 0)).isEqualTo(expected);
            runtime.tickEnemies("a"); // the per-player interval has not elapsed yet
            assertThat(enemies).hasSize(expected * 2);
            now.addAndGet(2000);
        }
    }

    @Test void strandedEnemiesWaitUntilAPlayerEntersAggroRange() throws Exception {
        runtime.setTerrain(new CombatCollisionWorld(List.of()));
        runtime.createRoom("a");
        Map<String, AtomicReference<EnemySnapshot>> enemies = field(runtime, "a", "enemies");
        enemies.put("e", new AtomicReference<>(new EnemySnapshot("e", new Position(0, 501.02, 0), Rotation.IDENTITY, 100, 100, false, 3.2)));
        double outside = EnemyBalance.DEFAULT.aggroRadius() + 5;
        playerAt("p", outside, 500, 0); runtime.tickEnemyMovement("a");
        now.addAndGet(50); playerAt("p", outside, 500, 0); runtime.tickEnemyMovement("a");
        assertThat(enemies.get("e").get().position().x()).isZero();

        playerAt("p", outside - 10, 500, 0);
        now.addAndGet(50); runtime.tickEnemyMovement("a");
        assertThat(enemies.get("e").get().position().x()).isGreaterThan(0);
    }

    @Test void strandedEnemiesDespawnAfterTheGracePeriod() throws Exception {
        runtime.setTerrain(new CombatCollisionWorld(List.of()));
        runtime.createRoom("a");
        Map<String, AtomicReference<EnemySnapshot>> enemies = field(runtime, "a", "enemies");
        enemies.put("left-behind", new AtomicReference<>(new EnemySnapshot("left-behind", new Position(0, -500, 0), Rotation.IDENTITY, 100, 100, false, 3.2)));
        playerAt("p", 0, 500, 0); runtime.tickEnemies("a");
        now.addAndGet(DedicatedRoomRuntime.ENEMY_STRANDED_DESPAWN_MS - 1);
        playerAt("p", 0, 500, 0); runtime.tickEnemies("a");
        assertThat(enemies).containsKey("left-behind");
        now.addAndGet(1); playerAt("p", 0, 500, 0); runtime.tickEnemies("a");
        assertThat(enemies).doesNotContainKey("left-behind");
        // The player's own fresh spawns are engaged, so they stay.
        assertThat(enemiesNear(enemies, 0, 500, 0)).isEqualTo(enemies.size()).isPositive();
    }

    @Test void respawnedPlayerIsUntargetableUntilItReportsAndProtectedFromThen() throws Exception {
        runtime.setTerrain(new CombatCollisionWorld(List.of()));
        runtime.createRoom("a");
        Map<String, AtomicReference<EnemySnapshot>> enemies = field(runtime, "a", "enemies");
        Map<String, Double> health = field(runtime, "a", "playerHealth");
        playerAt("p", 0, 501.02, 0);
        runtime.requestPlayerDeath("a", "p"); now.addAndGet(1000);
        assertThat(runtime.requestPlayerRespawn("a", "p")).isPresent();
        // The crowd that killed the player is still standing on its last reported position.
        enemies.put("killer", new AtomicReference<>(new EnemySnapshot("killer", new Position(0, 501.02, 0), Rotation.IDENTITY, 100, 100, false, 3.2)));

        // The client takes longer than the protection window to load its new spawn point.
        for (int tick = 0; tick < 100; tick++) { now.addAndGet(50); runtime.tickEnemyMovement("a"); }
        assertThat(health.get("p")).isEqualTo(100);
        assertThat(enemies.get("killer").get().position().x()).isZero();

        runtime.drainWorldState("a");
        playerAt("p", 0, 501.02, 0);
        assertThat(spawnProtection(runtime.drainWorldState("a")))
                .containsEntry("p", DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS);
        now.addAndGet(50); runtime.tickEnemyMovement("a");
        assertThat(health.get("p")).isEqualTo(100);
    }

    @Test void fullRoomRecyclesTheFarthestIdleEnemyButNeverAnEngagedOne() throws Exception {
        runtime.setTerrain(new CombatCollisionWorld(List.of()));
        runtime.createRoom("a");
        Map<String, AtomicReference<EnemySnapshot>> enemies = field(runtime, "a", "enemies");
        for (int i = 0; i < EnemyBalance.DEFAULT.roomMaxCount(); i++) {
            // Idle enemies on the far side; the higher the index, the farther from the player.
            enemies.put("idle-" + i, new AtomicReference<>(new EnemySnapshot("idle-" + i,
                    new Position(i * 5, -500, 0), Rotation.IDENTITY, 100, 100, false, 3.2)));
        }
        playerAt("p", 0, 500, 0); runtime.tickEnemies("a");
        assertThat(enemies).hasSize(EnemyBalance.DEFAULT.roomMaxCount())
                .doesNotContainKey("idle-" + (EnemyBalance.DEFAULT.roomMaxCount() - 1));
        assertThat(enemiesNear(enemies, 0, 500, 0)).isEqualTo(1);

        enemies.clear();
        for (int i = 0; i < EnemyBalance.DEFAULT.roomMaxCount(); i++) {
            enemies.put("near-" + i, new AtomicReference<>(new EnemySnapshot("near-" + i,
                    new Position(i, 500, 30), Rotation.IDENTITY, 100, 100, false, 3.2)));
        }
        enemies.remove("near-0"); playerAt("other", 0, -500, 0);
        enemies.put("far", new AtomicReference<>(new EnemySnapshot("far", new Position(0, -500, 30), Rotation.IDENTITY, 100, 100, false, 3.2)));
        now.addAndGet(2000); playerAt("p", 0, 500, 0); playerAt("other", 0, -500, 0); runtime.tickEnemies("a");
        // Everything is engaged with someone, so the cap blocks the spawn instead of deleting a live fight.
        assertThat(enemies).hasSize(EnemyBalance.DEFAULT.roomMaxCount()).containsKey("far");
    }

    @Test void deathRemovesSnowballAndRejectsLateSyncUntilRespawn() {
        runtime.createRoom("a"); player("a", "p");
        ObjectNode snowball = JSON.createObjectNode().put("ownerPeerId", "p").put("radius", 1);
        runtime.apply("a", "p", new DedicatedNetworkMessage("snowballSync", snowball, "p"));
        assertThat(((Map<?, ?>) runtime.initialSync("a").get("snowballs")).containsKey("p")).isTrue();

        runtime.requestPlayerDeath("a", "p");
        runtime.apply("a", "p", new DedicatedNetworkMessage("snowballSync", snowball, "p"));
        assertThat((Map<?, ?>) runtime.initialSync("a").get("snowballs")).isEmpty();

        now.addAndGet(1000);
        runtime.requestPlayerRespawn("a", "p");
        runtime.apply("a", "p", new DedicatedNetworkMessage("snowballSync", snowball, "p"));
        assertThat(((Map<?, ?>) runtime.initialSync("a").get("snowballs")).containsKey("p")).isTrue();
    }

}

package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.random.RandomGenerator;

import org.junit.jupiter.api.Test;

import com.example.planet_server.dedicated.DedicatedRoomRuntime.EnemySnapshot;
import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;

class EnemyBalanceTest {
    final AtomicLong now = new AtomicLong(10_000);
    final DedicatedRoomRuntime runtime = new DedicatedRoomRuntime(now::get);

    static RandomGenerator roll(double value) {
        return new RandomGenerator() {
            @Override public long nextLong() { return 0; }
            @Override public double nextDouble() { return value; }
        };
    }

    @Test void levelCurvesRampAndClamp() {
        var balance = EnemyBalance.DEFAULT;
        assertThat(balance.maxPerPlayerAt(1)).isEqualTo(8);
        assertThat(balance.maxPerPlayerAt(6)).isEqualTo(9);
        assertThat(balance.maxPerPlayerAt(100)).isEqualTo(10);
        assertThat(balance.spawnIntervalMs().at(1)).isEqualTo(2000);
        assertThat(balance.spawnIntervalMs().at(100)).isEqualTo(800);
        assertThat(balance.eliteChance().at(0)).isEqualTo(balance.eliteChance().at(1));
    }

    @Test void rangedEnemiesUnlockAtLevelTenAndReachThirtyPercentAtTwenty() {
        var balance = EnemyBalance.DEFAULT;
        assertThat(balance.pickType(9, roll(0))).isEqualTo(EnemyType.MELEE);
        assertThat(balance.pickType(10, roll(0.09))).isEqualTo(EnemyType.RANGED);
        assertThat(balance.pickType(10, roll(0.11))).isEqualTo(EnemyType.MELEE);
        assertThat(balance.pickType(20, roll(0.29))).isEqualTo(EnemyType.RANGED);
        assertThat(balance.pickType(60, roll(0.31))).isEqualTo(EnemyType.MELEE);
    }

    @Test void documentOverridesOnlyTheFieldsItContains() {
        var balance = EnemyBalance.fromDocument(Map.of("enemy", Map.of(
                "aggroRadius", 90L,
                "hpMultiplier", Map.of("perLevel", 0.5),
                "spawnTable", Map.of("RANGED", Map.of("minLevel", 5)),
                "projectile", Map.of("speed", 20))));
        assertThat(balance.aggroRadius()).isEqualTo(90);
        assertThat(balance.hpMultiplier().at(3)).isEqualTo(2);
        assertThat(balance.hpMultiplier().max()).isEqualTo(EnemyBalance.DEFAULT.hpMultiplier().max());
        assertThat(balance.spawnMaxRadius()).isEqualTo(EnemyBalance.DEFAULT.spawnMaxRadius());
        assertThat(balance.spawnTable().get(EnemyType.RANGED).minLevel()).isEqualTo(5);
        assertThat(balance.spawnTable().get(EnemyType.RANGED).share()).isEqualTo(EnemyBalance.DEFAULT.spawnTable().get(EnemyType.RANGED).share());
        assertThat(balance.projectile().speed()).isEqualTo(20);
        assertThat(balance.projectile().damage()).isEqualTo(EnemyBalance.DEFAULT.projectile().damage());
        assertThat(EnemyBalance.fromDocument(null)).isEqualTo(EnemyBalance.DEFAULT);
        assertThat(EnemyBalance.fromDocument(Map.of())).isEqualTo(EnemyBalance.DEFAULT);
    }

    @Test void invalidDocumentsAreRejectedAsAWhole() {
        for (Map<String, Object> enemy : List.<Map<String, Object>>of(
                Map.of("aggroRadius", 40), // below spawnMaxRadius
                Map.of("roomMaxCount", "many"),
                Map.of("roomMaxCount", 12.5),
                Map.of("eliteChance", Map.of("max", 2)),
                Map.of("spawnTable", Map.of("BOSS", Map.of("minLevel", 1))),
                Map.of("spawnTable", Map.of("RANGED", Map.of("share", Map.of("max", 1.5)))),
                Map.of("ranged", Map.of("preferredMinDistance", 30)), // above preferredMaxDistance
                Map.of("projectile", Map.of("homingDistance", 80)), // beyond maxDistance
                Map.of("targeting", Map.of("threatHalfLifeMs", 0)),
                Map.of("melee", Map.of("slotRadius", 3)), // beyond attackRange
                Map.of("melee", Map.of("slotCount", 6.5)))) {
            assertThatThrownBy(() -> EnemyBalance.fromDocument(Map.of("enemy", enemy)))
                    .as(enemy.toString()).isInstanceOf(IllegalArgumentException.class);
        }

        var store = new EnemyBalanceStore(null, false);
        assertThat(store.apply(Map.of("enemy", Map.of("aggroRadius", 90)))).isTrue();
        assertThat(store.apply(Map.of("enemy", Map.of("aggroRadius", 10)))).isFalse();
        assertThat(store.current().aggroRadius()).isEqualTo(90); // last good balance stays
        assertThat(store.apply(null)).isTrue();
        assertThat(store.current()).isEqualTo(EnemyBalance.DEFAULT); // deleting the document restores defaults
    }

    @SuppressWarnings("unchecked")
    @Test void documentRoundTripsAndLevaSavesNotifyOnlyRealChanges() {
        assertThat(EnemyBalance.fromDocument(EnemyBalance.DEFAULT.toDocument())).isEqualTo(EnemyBalance.DEFAULT);

        var store = new EnemyBalanceStore(null, false);
        List<EnemyBalance> seen = new java.util.ArrayList<>();
        store.onChange(seen::add);
        Map<String, Object> enemy = new java.util.HashMap<>((Map<String, Object>) EnemyBalance.DEFAULT.toDocument().get("enemy"));
        enemy.put("aggroRadius", 80.0);
        assertThat(store.save(enemy).aggroRadius()).isEqualTo(80);
        store.save(enemy);
        assertThat(seen).hasSize(1); // an identical edit is not re-broadcast

        assertThatThrownBy(() -> store.save(Map.of("aggroRadius", 10))).isInstanceOf(IllegalArgumentException.class);
        assertThat(store.current().aggroRadius()).isEqualTo(80);

        assertThat(store.save(null)).isEqualTo(EnemyBalance.DEFAULT); // reset button
        assertThat(seen).hasSize(2);
    }

    @Test void spawnsScaleWithTheirOwnersLevelAndPickUpLiveBalanceChanges() throws Exception {
        runtime.setTerrain(new CombatCollisionWorld(List.of()));
        runtime.createRoom("a");
        Map<String, PlayerProgression> progression = CombatAuthorityTest.field(runtime, "a", "progression");
        Map<String, AtomicReference<EnemySnapshot>> enemies = CombatAuthorityTest.field(runtime, "a", "enemies");
        place("veteran");
        // This test is about ordinary spawns; keep the boss hunt for a high-level player out of the count.
        CombatAuthorityTest.setField(runtime, "a", "nextBossAt", Long.MAX_VALUE);
        progression.get("veteran").addExperience(100_000);
        int level = progression.get("veteran").level();
        // No elites and no ranged enemies, so hp and speed are deterministic.
        runtime.setBalance(EnemyBalance.fromDocument(Map.of("enemy", Map.of(
                "eliteChance", Map.of("base", 0, "perLevel", 0, "min", 0, "max", 0),
                "spawnTable", Map.of("RANGED", Map.of("share", Map.of("base", 0, "perLevel", 0, "min", 0, "max", 0)))))));

        runtime.tickEnemies("a");
        EnemySnapshot first = enemies.values().iterator().next().get();
        assertThat(first.type()).isEqualTo(EnemyType.MELEE);
        assertThat(first.maxHp()).isEqualTo(100 * EnemyBalance.DEFAULT.hpMultiplier().at(level));
        assertThat(first.moveSpeed()).isEqualTo(2.56 * EnemyBalance.DEFAULT.moveSpeedMultiplier().at(level));

        // High level shortens the interval to its floor: 800ms later the next enemy arrives.
        now.addAndGet(800); place("veteran"); runtime.tickEnemies("a");
        assertThat(enemies).hasSize(2);

        // A live patch applies on the very next tick without recreating the runtime.
        runtime.setBalance(EnemyBalance.fromDocument(Map.of("enemy", Map.of(
                "maxPerPlayer", Map.of("base", 2, "perLevel", 0, "min", 0, "max", 2)))));
        now.addAndGet(5000); place("veteran"); runtime.tickEnemies("a");
        assertThat(enemies).hasSize(2);
    }

    @Test void rangedSpawnsUseRangedStatsAndWaitAFullIntervalBeforeFiring() throws Exception {
        runtime.setTerrain(new CombatCollisionWorld(List.of()));
        runtime.createRoom("a");
        Map<String, AtomicReference<EnemySnapshot>> enemies = CombatAuthorityTest.field(runtime, "a", "enemies");
        Map<String, Long> nextFireAt = CombatAuthorityTest.field(runtime, "a", "nextEnemyFireAt");
        runtime.setBalance(EnemyBalance.fromDocument(Map.of("enemy", Map.of(
                "eliteChance", Map.of("base", 0, "perLevel", 0, "min", 0, "max", 0),
                "spawnTable", Map.of("RANGED", Map.of("minLevel", 1, "share", Map.of("base", 1, "perLevel", 0, "min", 0, "max", 1)))))));
        place("p"); runtime.tickEnemies("a");
        EnemySnapshot ranged = enemies.values().iterator().next().get();
        assertThat(ranged.type()).isEqualTo(EnemyType.RANGED);
        assertThat(ranged.maxHp()).isEqualTo(100 * EnemyBalance.DEFAULT.ranged().hpMultiplier());
        assertThat(ranged.moveSpeed()).isEqualTo(EnemyBalance.DEFAULT.ranged().moveSpeed());
        assertThat(nextFireAt.get(ranged.id())).isEqualTo(now.get() + (long) EnemyBalance.DEFAULT.ranged().fireIntervalMs());
    }

    void place(String player) {
        runtime.apply("a", player, new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(0, 500, 0), player));
    }
}

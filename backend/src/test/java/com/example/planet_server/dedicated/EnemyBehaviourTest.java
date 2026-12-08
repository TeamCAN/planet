package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.example.planet_server.dedicated.DedicatedRoomRuntime.EnemySnapshot;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.Position;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.Rotation;
import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;

class EnemyBehaviourTest {
    final AtomicLong now = new AtomicLong(10_000);
    final DedicatedRoomRuntime runtime = new DedicatedRoomRuntime(now::get);
    Map<String, AtomicReference<EnemySnapshot>> enemies;
    Map<String, Double> health;

    @BeforeEach void room() throws Exception {
        runtime.setTerrain(new CombatCollisionWorld(List.of()));
        runtime.createRoom("a");
        enemies = CombatAuthorityTest.field(runtime, "a", "enemies");
        health = CombatAuthorityTest.field(runtime, "a", "playerHealth");
    }

    void playerAt(String player, double x, double y, double z) {
        runtime.apply("a", player, new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(x, y, z), player));
    }

    /** Places an enemy on the sphere surface at the given arc distance from the north pole along +x. */
    void enemyAt(String id, EnemyType type, double arc) {
        double angle = arc / 500;
        enemies.put(id, new AtomicReference<>(new EnemySnapshot(id,
                new Position(Math.sin(angle) * 501.02, Math.cos(angle) * 501.02, 0), Rotation.IDENTITY, 100, 100, false, 2.8, type)));
    }

    double distanceToPole(String id) {
        Position p = enemies.get(id).get().position();
        return Math.sqrt(p.x() * p.x() + Math.pow(p.y() - 500, 2) + p.z() * p.z());
    }

    /** Advances past spawn protection, then runs n server ticks of 50ms. */
    void ticks(int n, Runnable eachTick) {
        for (int i = 0; i < n; i++) {
            now.addAndGet(50);
            eachTick.run();
            runtime.tickEnemyMovement("a");
            runtime.tickEnemyProjectiles("a");
        }
    }

    @Test void rangedEnemiesHoldTheirBandAroundTheTarget() {
        playerAt("p", 0, 500, 0);
        enemyAt("far", EnemyType.RANGED, 40);
        enemyAt("hold", EnemyType.RANGED, 18);
        enemyAt("near", EnemyType.RANGED, 6);
        double far = distanceToPole("far"), hold = distanceToPole("hold"), near = distanceToPole("near");
        ticks(10, () -> playerAt("p", 0, 500, 0));
        assertThat(distanceToPole("far")).isLessThan(far);
        assertThat(distanceToPole("hold")).isCloseTo(hold, org.assertj.core.data.Offset.offset(0.05));
        assertThat(distanceToPole("near")).isGreaterThan(near);
    }

    @Test void homingShotsHitAStationaryTargetButSpawnProtectionStillBlocksTheDamage() {
        playerAt("p", 0, 500, 0);
        enemyAt("shooter", EnemyType.RANGED, 18);
        ticks(2, () -> playerAt("p", 0, 500, 0));
        Map<String, Object> state = runtime.drainProjectileState("a");
        assertThat((List<?>) state.get("projectiles")).hasSize(1);
        ticks(40, () -> playerAt("p", 0, 500, 0));
        assertThat(health.get("p")).isEqualTo(100); // fresh Ember spawn, still protected
        assertThat(runtime.drainContactDamage("a")).isEmpty();

        now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS);
        ticks(60, () -> playerAt("p", 0, 500, 0));
        assertThat(health.get("p")).isLessThanOrEqualTo(100 - EnemyBalance.DEFAULT.projectile().damage());
        assertThat((List<?>) runtime.drainProjectileState("a").get("impacts")).isNotEmpty();
        assertThat(runtime.drainContactDamage("a")).isNotEmpty().allSatisfy(event -> {
            assertThat(event.damageKind()).isEqualTo(DedicatedRoomRuntime.DamageKind.PROJECTILE);
            assertThat(event.sourcePosition()).isNotNull();
            assertThat(event.sourcePosition().x()).isGreaterThan(10);
        });
    }

    @Test void contactDamageCapturesTheEnemyPosition() {
        playerAt("p", 0, 500, 0);
        now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS);
        playerAt("p", 0, 500, 0);
        enemyAt("touching", EnemyType.MELEE, .5);
        Position source = enemies.get("touching").get().position();
        runtime.tickEnemyMovement("a");
        assertThat(runtime.drainContactDamage("a")).singleElement().satisfies(event -> {
            assertThat(event.sourcePosition()).isEqualTo(source);
            assertThat(event.damageKind()).isEqualTo(DedicatedRoomRuntime.DamageKind.MELEE);
        });
    }

    @Test void turnRateDecidesWhetherAStrafingTargetCanDodge() {
        for (boolean canTurn : new boolean[] {false, true}) {
            DedicatedRoomRuntime local = new DedicatedRoomRuntime(now::get);
            local.setTerrain(new CombatCollisionWorld(List.of()));
            local.setBalance(EnemyBalance.fromDocument(Map.of("enemy", Map.of(
                    "projectile", Map.of("turnRateDegPerSec", canTurn ? 180 : 0, "speed", 10)))));
            local.createRoom("b");
            local.apply("b", "p", new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(0, 500, 0), "p"));
            now.addAndGet(DedicatedRoomRuntime.EMBER_SPAWN_PROTECTION_MS);
            try {
                Map<String, AtomicReference<EnemySnapshot>> shooters = CombatAuthorityTest.field(local, "b", "enemies");
                Map<String, Double> hp = CombatAuthorityTest.field(local, "b", "playerHealth");
                double angle = 18.0 / 500;
                shooters.put("s", new AtomicReference<>(new EnemySnapshot("s", new Position(Math.sin(angle) * 501.02,
                        Math.cos(angle) * 501.02, 0), Rotation.IDENTITY, 100, 100, false, 0, EnemyType.RANGED)));
                for (int i = 0; i < 2; i++) {
                    now.addAndGet(50);
                    local.apply("b", "p", new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(0, 500, 0), "p"));
                    local.tickEnemyMovement("b"); local.tickEnemyProjectiles("b");
                }
                // The shot is in flight; the target sidesteps 4 units and waits.
                shooters.clear();
                for (int i = 0; i < 80; i++) {
                    now.addAndGet(50);
                    local.apply("b", "p", new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(0, 500, 4), "p"));
                    local.tickEnemyProjectiles("b");
                }
                assertThat(hp.get("p")).as("turn rate allowed: %s", canTurn).isEqualTo(canTurn ? 90.0 : 100.0);
            } catch (Exception error) {
                throw new AssertionError(error);
            }
        }
    }

    @Test void wallsBlockLineOfSightSoRangedEnemiesHoldFire() {
        runtime.setTerrain(new CombatCollisionWorld(List.of(new float[] {9, 480, -20, 9, 530, -20, 9, 505, 20})));
        playerAt("p", 0, 500, 0);
        enemyAt("blocked", EnemyType.RANGED, 18);
        ticks(10, () -> playerAt("p", 0, 500, 0));
        assertThat((List<?>) runtime.drainProjectileState("a") == null ? List.of() : (List<?>) runtime.drainProjectileState("a").get("projectiles")).isEmpty();
    }

    @Test void damageDealtPullsTheEnemyOffTheClosestPlayerUntilTheThreatDecays() throws Exception {
        Map<String, String> targets = CombatAuthorityTest.field(runtime, "a", "enemyTargets");
        Map<String, Long> cooldowns = CombatAuthorityTest.field(runtime, "a", "nextEnemyFireAt");
        // Grounded from the start, so distances do not change when movement snaps it to the surface.
        enemies.put("e", new AtomicReference<>(new EnemySnapshot("e", new Position(0, 501.02, 0), Rotation.IDENTITY,
                1000, 1000, false, 0, EnemyType.MELEE)));
        Runnable pose = () -> { playerAt("shooter", 0, 500, -10); playerAt("close", 0, 501, 5); };
        ticks(2, pose);
        assertThat(targets.get("e")).isEqualTo("close");

        var shot = CombatAuthorityTest.shot(1, "e", "RIFLE");
        assertThat(runtime.applyWeaponFire("a", "shooter", shot)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a", "shooter", shot).orElseThrow().accepted()).isTrue();
        ticks(1, pose);
        assertThat(targets.get("e")).isEqualTo("shooter");

        // Threat halves every threatHalfLifeMs. Once it fades, stickiness still keeps the current
        // target while the rival is only slightly closer...
        now.addAndGet((long) EnemyBalance.DEFAULT.targeting().threatHalfLifeMs() * 6);
        ticks(1, pose);
        assertThat(targets.get("e")).isEqualTo("shooter");
        // ...and hands the enemy back once the attacker has clearly backed off.
        ticks(1, () -> { playerAt("shooter", 0, 500, -40); playerAt("close", 0, 501, 5); });
        assertThat(targets.get("e")).isEqualTo("close");
        assertThat(cooldowns).isEmpty();
    }

    @Test void beingShotFromOutsideAggroRangeStillDrawsTheEnemy() throws Exception {
        Map<String, String> targets = CombatAuthorityTest.field(runtime, "a", "enemyTargets");
        enemies.put("e", new AtomicReference<>(new EnemySnapshot("e", new Position(0, 510, 0), Rotation.IDENTITY,
                1000, 1000, false, 0, EnemyType.MELEE)));
        playerAt("shooter", 0, 500, 0);
        ticks(2, () -> playerAt("shooter", 0, 500, 0));
        assertThat(targets).containsEntry("e", "shooter");

        // Move the enemy far away: without threat it would idle, with threat it keeps the attacker.
        var shot = CombatAuthorityTest.shot(1, "e", "RIFLE");
        runtime.applyWeaponFire("a", "shooter", shot);
        runtime.applyHitscanCandidate("a", "shooter", shot);
        var far = enemies.get("e").get();
        enemies.get("e").set(far.withPose(new Position(0, -501, 0), Rotation.IDENTITY));
        ticks(1, () -> playerAt("shooter", 0, 500, 0));
        assertThat(targets).containsEntry("e", "shooter");
    }

    /** Places a melee enemy on the ground at the given distance and bearing from the north pole. */
    void meleeAt(String id, double distance, double bearing) {
        enemies.put(id, new AtomicReference<>(new EnemySnapshot(id, runtime.groundPosition(new DedicatedRoomRuntime.Vec3(
                Math.cos(bearing) * distance, 500, Math.sin(bearing) * distance), false).toPosition(),
                Rotation.IDENTITY, 100, 100, false, 3.2, EnemyType.MELEE)));
    }

    long countInRing(MeleeSlots slots, MeleeSlots.Ring ring) {
        return enemies.keySet().stream().filter(id -> slots.ringOf(id) == ring).count();
    }

    @Test void meleeCrowdsSplitIntoAttackersWaitersAndAHeldBackRest() throws Exception {
        MeleeSlots slots = CombatAuthorityTest.field(runtime, "a", "meleeSlots");
        var melee = EnemyBalance.DEFAULT.melee();
        playerAt("p", 0, 500, 0);
        for (int i = 0; i < 24; i++) meleeAt("m" + i, 8 + i % 3, 2 * Math.PI * i / 24);
        // Kept alive while the crowd settles: a dead player has no ring at all.
        ticks(200, () -> { playerAt("p", 0, 500, 0); health.put("p", 100.0); });

        assertThat(countInRing(slots, MeleeSlots.Ring.APPROACH)).isEqualTo(melee.slotCount());
        assertThat(countInRing(slots, MeleeSlots.Ring.WAITING)).isEqualTo(melee.waitSlotCount());
        // Attackers stand on their ring, everyone else stays out of touching range.
        for (String id : enemies.keySet()) {
            if (slots.ringOf(id) == MeleeSlots.Ring.APPROACH) assertThat(distanceToPole(id)).as(id).isLessThan(melee.attackRange() + 0.5);
            else assertThat(distanceToPole(id)).as(id).isGreaterThan(melee.waitRadius() - 0.5);
        }
        // No two enemies end up inside each other.
        List<Position> positions = enemies.values().stream().map(ref -> ref.get().position()).toList();
        for (int a = 0; a < positions.size(); a++) for (int b = a + 1; b < positions.size(); b++) {
            Position p = positions.get(a), q = positions.get(b);
            assertThat(Math.sqrt(Math.pow(p.x() - q.x(), 2) + Math.pow(p.y() - q.y(), 2) + Math.pow(p.z() - q.z(), 2)))
                    .as("%s vs %s", a, b).isGreaterThan(1.3);
        }

        // One 800ms cooldown window: every attacker lands exactly one hit, nobody else lands any.
        runtime.drainContactDamage("a");
        ticks(16, () -> playerAt("p", 0, 500, 0));
        assertThat(runtime.drainContactDamage("a")).hasSize(melee.slotCount());
    }

    @Test void aWaiterTakesOverWhenAnAttackerDiesAndClaimsFollowTheTarget() throws Exception {
        MeleeSlots slots = CombatAuthorityTest.field(runtime, "a", "meleeSlots");
        int attackers = EnemyBalance.DEFAULT.melee().slotCount();
        playerAt("p", 0, 500, 0);
        for (int i = 0; i < attackers + 2; i++) meleeAt("m" + i, 8, 2 * Math.PI * i / (attackers + 2));
        Runnable alive = () -> { playerAt("p", 0, 500, 0); health.put("p", 100.0); };
        ticks(120, alive);
        assertThat(countInRing(slots, MeleeSlots.Ring.WAITING)).isEqualTo(2);

        String dead = enemies.keySet().stream().filter(id -> slots.ringOf(id) == MeleeSlots.Ring.APPROACH).findFirst().orElseThrow();
        enemies.remove(dead);
        ticks(1, alive);
        assertThat(slots.ringOf(dead)).isNull();
        assertThat(countInRing(slots, MeleeSlots.Ring.APPROACH)).isEqualTo(attackers);
        assertThat(countInRing(slots, MeleeSlots.Ring.WAITING)).isEqualTo(1);

        // The player leaves Ember: every reservation on them is dropped.
        runtime.removePlayer("a", "p");
        playerAt("other", 0, -500, 0);
        ticks(1, () -> playerAt("other", 0, -500, 0));
        assertThat(enemies.keySet()).allSatisfy(id -> assertThat(slots.ringOf(id)).isNull());
    }

    @Test void rangedEnemiesNeverTakeAMeleeSpot() throws Exception {
        MeleeSlots slots = CombatAuthorityTest.field(runtime, "a", "meleeSlots");
        playerAt("p", 0, 500, 0);
        enemyAt("r", EnemyType.RANGED, 6);
        meleeAt("m", 6, 2);
        ticks(5, () -> playerAt("p", 0, 500, 0));
        assertThat(slots.ringOf("r")).isNull();
        assertThat(slots.ringOf("m")).isEqualTo(MeleeSlots.Ring.APPROACH);
    }
}

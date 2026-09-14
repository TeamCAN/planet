package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.*;
import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;

class EnemyTerrainReactionTest {
    private static CombatCollisionWorld floor(float height) {
        return new CombatCollisionWorld(List.of(new float[] {
            -100,height,-100, 100,height,-100, 100,height,100,
            -100,height,-100, 100,height,100, -100,height,100
        }));
    }

    @Test void groundPlacementUsesTerrainHeightAndEliteModelExtent() {
        DedicatedRoomRuntime runtime = new DedicatedRoomRuntime();
        runtime.setTerrain(floor(480));
        assertThat(runtime.groundPosition(new Vec3(0, 501.2, 0), false).y()).isCloseTo(481.02, within(0.00001));
        assertThat(runtime.groundPosition(new Vec3(0, 501.2, 0), true).y()).isCloseTo(481.72, within(0.00001));
        runtime.setTerrain(floor(523));
        assertThat(runtime.groundPosition(new Vec3(0, 501.2, 0), false).y()).isCloseTo(524.02, within(0.00001));
    }

    @Test void weaponSpecificKnockbackMovesAlongGroundAndHitSequenceCannotReplay() throws Exception {
        double rifle = displacement("RIFLE");
        double pistol = displacement("PISTOL");
        assertThat(rifle).isGreaterThan(0.2);
        assertThat(pistol).isGreaterThan(rifle * 1.8);
    }

    @Test void debugKnockbackSupportsZeroAndClampsOversizedValues() throws Exception {
        double zero = displacement("RIFLE", 0);
        double normal = displacement("RIFLE", 1);
        double maximum = displacement("RIFLE", 100);
        assertThat(normal).isGreaterThan(zero);
        assertThat(maximum).isGreaterThan(normal * 10);
        assertThat(displacement("RIFLE", 1000)).isCloseTo(maximum, within(0.00001));
        assertThat(displacement("RIFLE", -1)).isCloseTo(zero, within(0.00001));
    }

    private double displacement(String weapon) throws Exception {
        return displacement(weapon, 3);
    }

    private double displacement(String weapon, double multiplier) throws Exception {
        AtomicLong now = new AtomicLong(10000);
        DedicatedRoomRuntime runtime = new DedicatedRoomRuntime(now::get);
        runtime.setTerrain(floor(499));
        runtime.createRoom("a");
        runtime.apply("a", "p", new DedicatedNetworkMessage("transform", CombatAuthorityTest.transform(0,500,0), "p"));
        Map<String, AtomicReference<EnemySnapshot>> enemies = CombatAuthorityTest.field(runtime, "a", "enemies");
        enemies.put("e", new AtomicReference<>(new EnemySnapshot("e", new Position(0,500.02,10), Rotation.IDENTITY,100,100,false,3.2)));
        var shot = CombatAuthorityTest.shot(1, "e", weapon);
        shot.put("knockbackMultiplier", multiplier);
        shot.withObject("/direction").put("y",0).put("z",1);
        shot.withObject("/hitDirection").put("y",0).put("z",1);
        assertThat(runtime.applyWeaponFire("a","p",shot)).isTrue();
        assertThat(runtime.applyHitscanCandidate("a","p",shot).orElseThrow().accepted()).isTrue();
        assertThat(runtime.applyHitscanCandidate("a","p",shot).orElseThrow().accepted()).isFalse();
        runtime.tickEnemyMovement("a");
        now.addAndGet(50); runtime.tickEnemyMovement("a");
        EnemySnapshot next = enemies.get("e").get();
        assertThat(next.hitSequence()).isEqualTo(1);
        assertThat(next.hitWeapon()).isEqualTo(weapon);
        assertThat(next.position().y()).isCloseTo(500.02, within(0.01));
        return next.position().z() - 10;
    }
}

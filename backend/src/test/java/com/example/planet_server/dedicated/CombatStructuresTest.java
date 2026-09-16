package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import org.junit.jupiter.api.Test;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.Vec3;

class CombatStructuresTest {
    @Test void fastMovementCannotTunnelAndSlidesAlongWall() {
        var result = CombatStructures.move(new Vec3(-6, 500.5, -10), new Vec3(6, 500.5, -9), false);
        assertThat(result.x()).isLessThan(-5.02);
        assertThat(result.z()).isCloseTo(-9, within(0.001));
    }

    @Test void eliteBodyStopsFurtherFromStructure() {
        var start = new Vec3(-8, 500.5, -10);
        var end = new Vec3(8, 500.5, -10);
        assertThat(CombatStructures.move(start, end, true).x())
            .isLessThan(CombatStructures.move(start, end, false).x() - 0.6);
    }

    @Test void motionAboveStructureIsUnobstructedAndRaysHitItsFace() {
        var end = new Vec3(8, 510, -10);
        assertThat(CombatStructures.move(new Vec3(-8, 510, -10), end, false)).isEqualTo(end);
        var hit = CombatStructures.trace(new Vec3(-8, 500.5, -10), new Vec3(8, 500.5, -10), 0);
        assertThat(hit).isNotNull();
        assertThat(hit.position().x()).isEqualTo(-4);
        assertThat(CombatStructures.trace(new Vec3(-8, 500.5, 10), new Vec3(8, 500.5, 10), 0)).isNull();
    }
}

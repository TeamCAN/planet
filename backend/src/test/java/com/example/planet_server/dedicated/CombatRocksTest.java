package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import java.util.List;
import org.junit.jupiter.api.Test;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.Vec3;

class CombatRocksTest {
    private final CombatRocks rocks = new CombatRocks(List.of(new CombatRocks.Hull(new Vec3(0, 0, 0), Math.sqrt(3), List.of(
        new CombatRocks.Plane(new Vec3(1, 0, 0), 1), new CombatRocks.Plane(new Vec3(-1, 0, 0), 1),
        new CombatRocks.Plane(new Vec3(0, 1, 0), 1), new CombatRocks.Plane(new Vec3(0, -1, 0), 1),
        new CombatRocks.Plane(new Vec3(0, 0, 1), 1), new CombatRocks.Plane(new Vec3(0, 0, -1), 1)))));

    @Test void chaseAndFastKnockbackCannotCrossRock() {
        var start = new Vec3(-5, 0, 0);
        var result = rocks.move(start, new Vec3(50, 0, 0), false);
        assertThat(result.x()).isCloseTo(-2.021, within(.00001));
        assertThat(rocks.contains(result, false)).isFalse();
        assertThat(rocks.move(start, new Vec3(-4, 0, 0), false)).isEqualTo(new Vec3(-4, 0, 0));
    }

    @Test void eliteEnvelopeAndSlidingArePreserved() {
        var start = new Vec3(-5, 0, 0);
        var end = new Vec3(5, 0, 1);
        var normal = rocks.move(start, end, false);
        assertThat(normal.x()).isLessThan(-2.02);
        assertThat(normal.z()).isCloseTo(1, within(.00001));
        assertThat(rocks.move(start, end, true).x()).isLessThan(normal.x() - .69);
    }

    @Test void motionAboveRockAndEscapeFromExistingOverlapRemainPossible() {
        var end = new Vec3(5, 5, 0);
        assertThat(rocks.move(new Vec3(-5, 5, 0), end, false)).isEqualTo(end);
        assertThat(rocks.contains(new Vec3(0, 0, 0), false)).isTrue();
        assertThat(rocks.move(new Vec3(0, 0, 0), new Vec3(5, 0, 0), false)).isEqualTo(new Vec3(5, 0, 0));
    }

    @Test void exportedEmberHullsLoadAndBlockAWorldSpaceRay() throws Exception {
        try (var input = new java.util.zip.GZIPInputStream(getClass().getResourceAsStream("/ember-combat-rocks.json.gz"))) {
            var data = new com.fasterxml.jackson.databind.ObjectMapper().readTree(input);
            assertThat(data.size()).isGreaterThan(10);
            var center = data.get(0).path("center");
            var point = new Vec3(center.get(0).asDouble(), center.get(1).asDouble(), center.get(2).asDouble());
            assertThat(CombatRocks.ember().contains(point, false)).isTrue();
            assertThat(CombatRocks.ember().trace(point.add(new Vec3(50, 0, 0)), point, 0)).isNotNull();
        }
    }
}

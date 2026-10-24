package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;
import java.util.*;
import org.junit.jupiter.api.Test;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.Vec3;

class TriangleBvhTest {
    @Test void matchesPreviousLinearQueriesIncludingTiesAndDegenerateSegments() {
        Random random = new Random(1423);
        List<float[]> tiles = new ArrayList<>();
        for (int tile = 0; tile < 5; tile++) {
            float[] values = new float[300 * 9];
            for (int i = 0; i < values.length; i += 9) {
                float x = random.nextFloat() * 100 - 50, y = random.nextFloat() * 100 - 50, z = random.nextFloat() * 100 - 50;
                for (int corner = 0; corner < 3; corner++) {
                    values[i + corner * 3] = x + random.nextFloat() * 15;
                    values[i + corner * 3 + 1] = y + random.nextFloat() * 15;
                    values[i + corner * 3 + 2] = z + random.nextFloat() * 15;
                }
            }
            tiles.add(values);
        }
        tiles.add(tiles.getFirst().clone());
        var indexed = new CombatCollisionWorld(tiles);
        var linear = new LinearCombatCollisionWorldReference(tiles);
        for (int i = 0; i < 2500; i++) {
            Vec3 start = new Vec3(random.nextDouble() * 120 - 60, random.nextDouble() * 120 - 60, random.nextDouble() * 120 - 60);
            Vec3 end = i % 10 == 0 ? start : new Vec3(random.nextDouble() * 120 - 60, random.nextDouble() * 120 - 60, random.nextDouble() * 120 - 60);
            var expected = linear.trace(start, end);
            var actual = indexed.trace(start, end);
            if (expected == null) assertThat(actual).isNull();
            else {
                assertThat(actual).isNotNull();
                assertThat(actual.fraction()).isEqualTo(expected.fraction());
                assertThat(actual.position()).isEqualTo(expected.position());
                assertThat(actual.normal()).isEqualTo(expected.normal());
            }
        }
    }

    @Test void prunesDistantTrianglesAndPreservesBoundaryHits() {
        float[] vertices = new float[4096 * 9];
        for (int i = 0; i < 4096; i++) {
            float x = i * 10;
            float[] triangle = {x, 0, 0, x + 1, 0, 0, x, 1, 0};
            System.arraycopy(triangle, 0, vertices, i * 9, 9);
        }
        var bvh = new TriangleBvh(vertices);
        var query = new TriangleBvh.Query(new Vec3(0, 0, 1), new Vec3(0, 0, -1));
        bvh.trace(query, 0);
        assertThat(query.hit()).isNotNull();
        assertThat(query.nearest).isEqualTo(0.5);
        assertThat(query.tested).isLessThan(64);
        var empty = new CombatCollisionWorld(List.of(new float[0]));
        assertThat(empty.trace(new Vec3(0, 0, 0), new Vec3(0, 0, 0))).isNull();
    }
}

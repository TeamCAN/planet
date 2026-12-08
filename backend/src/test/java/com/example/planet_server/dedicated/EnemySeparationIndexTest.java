package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.PlayerPosition;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.Vec3;

class EnemySeparationIndexTest {
    private static final double RADIUS = 3.4;

    @Test void exactNeighborsKeepSnapshotOrderAcrossCellBoundariesAndNegativeCoordinates() {
        Random random = new Random(4721);
        List<PlayerPosition> snapshot = new ArrayList<>();
        for (int index = 0; index < 200; index++) snapshot.add(new PlayerPosition("e" + index,
                new Vec3(random.nextDouble() * 30 - 15, random.nextDouble() * 8 - 4, random.nextDouble() * 30 - 15)));
        snapshot.add(new PlayerPosition("boundary", new Vec3(-RADIUS, 0, 0)));
        snapshot.add(new PlayerPosition("origin", new Vec3(0, 0, 0)));
        snapshot.add(new PlayerPosition("same-position", new Vec3(0, 0, 0)));
        EnemySeparationIndex index = new EnemySeparationIndex(snapshot, RADIUS);
        for (PlayerPosition enemy : snapshot) {
            var expected = snapshot.stream().filter(other -> enemy.position().distanceTo(other.position()) < RADIUS).toList();
            var actual = index.nearby(enemy.position()).stream().map(EnemySeparationIndex.Neighbor::enemy)
                    .filter(other -> enemy.position().distanceTo(other.position()) < RADIUS).toList();
            assertThat(actual).containsExactlyElementsOf(expected);
        }
    }

    @Test void separatedEnemiesDoNotScanTheWholeRoom() {
        for (int count : new int[] {25, 50, 100, 200}) {
            List<PlayerPosition> snapshot = new ArrayList<>();
            for (int enemy = 0; enemy < count; enemy++) snapshot.add(new PlayerPosition("e" + enemy, new Vec3(enemy * 10, 500, 0)));
            EnemySeparationIndex index = new EnemySeparationIndex(snapshot, RADIUS);
            int candidates = snapshot.stream().mapToInt(enemy -> index.nearby(enemy.position()).size()).sum();
            assertThat(candidates).isEqualTo(count);
        }
    }

    @Test void denseCrowdsRetainAllRequiredNeighbors() {
        List<PlayerPosition> snapshot = new ArrayList<>();
        for (int enemy = 0; enemy < 100; enemy++) snapshot.add(new PlayerPosition("e" + enemy, new Vec3(0, 500, 0)));
        EnemySeparationIndex index = new EnemySeparationIndex(snapshot, RADIUS);
        assertThat(index.nearby(new Vec3(0, 500, 0)).stream().map(EnemySeparationIndex.Neighbor::enemy).toList())
                .containsExactlyElementsOf(snapshot);
    }
}

package com.example.planet_server.dedicated;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import com.example.planet_server.dedicated.DedicatedRoomRuntime.PlayerPosition;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.Vec3;

/** Broad phase over the immutable start-of-tick snapshot; callers keep the exact distance test. */
final class EnemySeparationIndex {
    private record Cell(int x, int y, int z) {}
    record Neighbor(int order, PlayerPosition enemy) {}
    private final double cellSize;
    private final Map<Cell, List<Neighbor>> cells = new HashMap<>();
    private final List<Neighbor> all = new ArrayList<>();

    EnemySeparationIndex(List<PlayerPosition> enemies, double radius) {
        cellSize = radius;
        for (int index = 0; index < enemies.size(); index++) {
            PlayerPosition enemy = enemies.get(index);
            Neighbor neighbor = new Neighbor(index, enemy);
            all.add(neighbor);
            cells.computeIfAbsent(cell(enemy.position()), ignored -> new ArrayList<>()).add(neighbor);
        }
    }

    List<Neighbor> nearby(Vec3 position) {
        Cell center = cell(position);
        List<Neighbor> result = new ArrayList<>();
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
            List<Neighbor> neighbors = cells.get(new Cell(center.x() + x, center.y() + y, center.z() + z));
            if (neighbors != null) result.addAll(neighbors);
            // Dense crowds need most of the snapshot anyway; avoid sorting a nearly complete copy.
            if (result.size() > all.size() / 2) return all;
        }
        // Preserve floating-point addition order from the former full snapshot scan.
        result.sort(Comparator.comparingInt(Neighbor::order));
        return result;
    }

    private Cell cell(Vec3 position) {
        return new Cell((int) Math.floor(position.x() / cellSize), (int) Math.floor(position.y() / cellSize),
                (int) Math.floor(position.z() / cellSize));
    }
}

package com.example.planet_server.dedicated;

import java.io.*;
import java.util.*;
import java.util.zip.GZIPInputStream;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.Vec3;

/** Immutable collider triangles exported from the same Geometry used by the client. */
final class CombatCollisionWorld {
    record Hit(Vec3 position, Vec3 normal, double fraction) {}
    private final List<TriangleBvh> tiles;
    private static class DefaultWorld {
        static final CombatCollisionWorld INSTANCE = load();
    }
    private static class EmberWorld {
        static final CombatCollisionWorld INSTANCE = load("/ember-combat-terrain.bin.gz");
    }
    static CombatCollisionWorld terrain() { return DefaultWorld.INSTANCE; }
    static CombatCollisionWorld emberTerrain() { return EmberWorld.INSTANCE; }
    CombatCollisionWorld(List<float[]> triangles) {
        tiles = triangles.stream().map(TriangleBvh::new).toList();
    }
    private static CombatCollisionWorld load() {
        return load("/combat-terrain.bin.gz");
    }

    private static CombatCollisionWorld load(String resource) {
        try (var raw = CombatCollisionWorld.class.getResourceAsStream(resource)) {
            if (raw == null) throw new IOException("Missing combat terrain; run export-combat-colliders.ts");
            try (var in = new DataInputStream(new GZIPInputStream(raw))) {
                int count = in.readInt();
                var tiles = new ArrayList<float[]>(count);
                for (int t = 0; t < count; t++) {
                    var values = new float[in.readInt() * 9];
                    for (int i = 0; i < values.length; i++) values[i] = in.readFloat();
                    tiles.add(values);
                }
                return new CombatCollisionWorld(tiles);
            }
        } catch (IOException error) { throw new UncheckedIOException(error); }
    }
    Hit trace(Vec3 start, Vec3 end) {
        var query = new TriangleBvh.Query(start, end);
        for (int i = 0; i < tiles.size(); i++) tiles.get(i).trace(query, i);
        Hit hit = query.hit();
        var structureHit = CombatStructures.trace(start, end, 0);
        return structureHit != null && (hit == null || structureHit.fraction() < hit.fraction()) ? structureHit : hit;
    }
}

package com.example.planet_server.dedicated;

import java.io.*;
import java.util.*;
import java.util.zip.GZIPInputStream;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.Vec3;

/** Immutable collider triangles exported from the same Geometry used by the client. */
final class CombatCollisionWorld {
    record Hit(Vec3 position, Vec3 normal, double fraction) {}
    private record Tile(float[] triangles, Vec3 min, Vec3 max) {}
    private final List<Tile> tiles;
    private static class DefaultWorld {
        static final CombatCollisionWorld INSTANCE = load();
    }
    private static class EmberWorld {
        static final CombatCollisionWorld INSTANCE = load("/ember-combat-terrain.bin.gz");
    }
    static CombatCollisionWorld terrain() { return DefaultWorld.INSTANCE; }
    static CombatCollisionWorld emberTerrain() { return EmberWorld.INSTANCE; }
    CombatCollisionWorld(List<float[]> triangles) {
        tiles = triangles.stream().map(values -> {
            double[] min = {Double.POSITIVE_INFINITY, Double.POSITIVE_INFINITY, Double.POSITIVE_INFINITY};
            double[] max = {Double.NEGATIVE_INFINITY, Double.NEGATIVE_INFINITY, Double.NEGATIVE_INFINITY};
            for (int i = 0; i < values.length; i++) {
                min[i % 3] = Math.min(min[i % 3], values[i]); max[i % 3] = Math.max(max[i % 3], values[i]);
            }
            return new Tile(values, new Vec3(min[0], min[1], min[2]), new Vec3(max[0], max[1], max[2]));
        }).toList();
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
        Vec3 direction = end.subtract(start);
        double nearest = 1.000001;
        Hit hit = null;
        for (Tile tile : tiles) {
            if (Math.max(start.x(), end.x()) < tile.min.x() || Math.min(start.x(), end.x()) > tile.max.x()
                || Math.max(start.y(), end.y()) < tile.min.y() || Math.min(start.y(), end.y()) > tile.max.y()
                || Math.max(start.z(), end.z()) < tile.min.z() || Math.min(start.z(), end.z()) > tile.max.z()) continue;
            float[] v = tile.triangles;
            for (int i = 0; i < v.length; i += 9) {
                // Scalar Moller-Trumbore: no temporary Vec3 allocations per triangle in the 20 Hz tick.
                double ax=v[i], ay=v[i+1], az=v[i+2];
                double bx=v[i+3], by=v[i+4], bz=v[i+5], cx=v[i+6], cy=v[i+7], cz=v[i+8];
                if (Math.max(start.x(),end.x()) < Math.min(ax,Math.min(bx,cx)) || Math.min(start.x(),end.x()) > Math.max(ax,Math.max(bx,cx))
                    || Math.max(start.y(),end.y()) < Math.min(ay,Math.min(by,cy)) || Math.min(start.y(),end.y()) > Math.max(ay,Math.max(by,cy))
                    || Math.max(start.z(),end.z()) < Math.min(az,Math.min(bz,cz)) || Math.min(start.z(),end.z()) > Math.max(az,Math.max(bz,cz))) continue;
                double e1x=bx-ax,e1y=by-ay,e1z=bz-az,e2x=cx-ax,e2y=cy-ay,e2z=cz-az;
                double px=direction.y()*e2z-direction.z()*e2y, py=direction.z()*e2x-direction.x()*e2z, pz=direction.x()*e2y-direction.y()*e2x;
                double determinant=e1x*px+e1y*py+e1z*pz;
                if (Math.abs(determinant)<1e-9) continue;
                double ox=start.x()-ax,oy=start.y()-ay,oz=start.z()-az;
                double u=(ox*px+oy*py+oz*pz)/determinant;
                if (u<0 || u>1) continue;
                double qx=oy*e1z-oz*e1y,qy=oz*e1x-ox*e1z,qz=ox*e1y-oy*e1x;
                double w=(direction.x()*qx+direction.y()*qy+direction.z()*qz)/determinant;
                if (w<0 || u+w>1) continue;
                double fraction=(e2x*qx+e2y*qy+e2z*qz)/determinant;
                if (fraction<0 || fraction>1 || fraction>=nearest) continue;
                Vec3 normal = new Vec3(e1y*e2z-e1z*e2y,e1z*e2x-e1x*e2z,e1x*e2y-e1y*e2x).normalizeOrDefault(new Vec3(0,1,0));
                if (normal.dot(direction)>0) normal=normal.scale(-1);
                nearest=fraction;
                hit=new Hit(start.add(direction.scale(fraction)),normal,fraction);
            }
        }
        var structureHit = CombatStructures.trace(start, end, 0);
        return structureHit != null && (hit == null || structureHit.fraction() < hit.fraction()) ? structureHit : hit;
    }
}

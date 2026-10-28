package com.example.planet_server.dedicated;

import java.io.*;
import java.util.*;
import java.util.zip.GZIPInputStream;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.Vec3;

/** Convex rock hulls exported from the actual Ember collider registration path. */
final class CombatRocks {
    record Plane(Vec3 normal, double offset) {}
    record Hull(Vec3 center, double radius, List<Plane> planes) {}
    private final List<Hull> hulls;
    private static class Ember { static final CombatRocks INSTANCE = load(); }
    static CombatRocks ember() { return Ember.INSTANCE; }
    CombatRocks(List<Hull> hulls) { this.hulls = List.copyOf(hulls); }

    private static CombatRocks load() {
        try (var raw = CombatRocks.class.getResourceAsStream("/ember-combat-rocks.json.gz")) {
            if (raw == null) throw new IOException("Missing Ember rocks; run the --export-ember-rocks browser export");
            try (var input = new GZIPInputStream(raw)) {
                var hulls = new ArrayList<Hull>();
                for (var node : new ObjectMapper().readTree(input)) {
                    var center = node.path("center");
                    var planes = new ArrayList<Plane>();
                    for (var plane : node.path("planes")) {
                        planes.add(new Plane(new Vec3(plane.get(0).asDouble(), plane.get(1).asDouble(), plane.get(2).asDouble()), plane.get(3).asDouble()));
                    }
                    hulls.add(new Hull(new Vec3(center.get(0).asDouble(), center.get(1).asDouble(), center.get(2).asDouble()), node.path("radius").asDouble(), List.copyOf(planes)));
                }
                return new CombatRocks(hulls);
            }
        } catch (IOException error) { throw new UncheckedIOException(error); }
    }

    boolean contains(Vec3 position, boolean elite) {
        double radius = elite ? 1.72 : 1.02;
        for (Hull hull : hulls) {
            if (position.subtract(hull.center()).lengthSq() > Math.pow(hull.radius() + radius, 2)) continue;
            boolean inside = true;
            for (Plane plane : hull.planes()) {
                if (plane.normal().dot(position) > plane.offset() + radius) { inside = false; break; }
            }
            if (inside) return true;
        }
        return false;
    }

    CombatCollisionWorld.Hit trace(Vec3 start, Vec3 end, double radius) {
        Vec3 movement = end.subtract(start);
        double lengthSq = movement.lengthSq(), nearest = 2;
        CombatCollisionWorld.Hit result = null;
        if (lengthSq < 1e-12) return null;
        for (Hull hull : hulls) {
            double fraction = Math.max(0, Math.min(1, hull.center().subtract(start).dot(movement) / lengthSq));
            if (start.add(movement.scale(fraction)).subtract(hull.center()).lengthSq() > Math.pow(hull.radius() + radius, 2)) continue;
            double enter = 0, leave = 1;
            Vec3 normal = null;
            for (Plane plane : hull.planes()) {
                double distance = plane.normal().dot(start) - plane.offset() - radius;
                double velocity = plane.normal().dot(movement);
                if (Math.abs(velocity) < 1e-10) {
                    if (distance > 0) { leave = -1; break; }
                } else if (velocity < 0) {
                    double crossing = -distance / velocity;
                    if (crossing >= enter) { enter = crossing; normal = plane.normal(); }
                } else leave = Math.min(leave, -distance / velocity);
                if (enter > leave) break;
            }
            // A body already inside may leave; new spawns are rejected by contains().
            if (normal != null && enter <= leave && enter < nearest) {
                nearest = enter;
                result = new CombatCollisionWorld.Hit(start.add(movement.scale(enter)), normal, enter);
            }
        }
        return result;
    }

    Vec3 move(Vec3 start, Vec3 end, boolean elite) {
        // Match the conservative body envelope already used for combat structures.
        double radius = elite ? 1.72 : 1.02;
        Vec3 position = start, remaining = end.subtract(start);
        for (int i = 0; i < 3 && remaining.lengthSq() > 1e-10; i++) {
            Vec3 target = position.add(remaining);
            var rock = trace(position, target, radius);
            var structure = CombatStructures.trace(position, target, radius);
            var hit = rock == null || (structure != null && structure.fraction() < rock.fraction()) ? structure : rock;
            if (hit == null) return target;
            position = hit.position().add(hit.normal().scale(0.001));
            remaining = remaining.scale(1 - hit.fraction());
            remaining = remaining.subtract(hit.normal().scale(Math.min(0, remaining.dot(hit.normal()))));
        }
        return position;
    }
}

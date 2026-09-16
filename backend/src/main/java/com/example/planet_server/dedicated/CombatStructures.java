package com.example.planet_server.dedicated;

import java.io.*;
import java.util.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.example.planet_server.dedicated.DedicatedRoomRuntime.Vec3;

/** Shared with the Ember client renderer. Expanded box sweeps prevent tunnelling. */
final class CombatStructures {
    record Box(Vec3 min, Vec3 max) {}
    static final List<Box> BOXES = load();
    private static List<Box> load() {
        try (var input = CombatStructures.class.getResourceAsStream("/combat-structures.json")) {
            if (input == null) throw new IOException("Missing combat structures");
            var boxes = new ArrayList<Box>();
            for (var node : new ObjectMapper().readTree(input)) {
                double x = node.path("x").asDouble(), z = node.path("z").asDouble();
                var size = node.path("size");
                double hx = size.get(0).asDouble() / 2, height = size.get(1).asDouble(), hz = size.get(2).asDouble() / 2;
                double y = Math.sqrt(500 * 500 - x * x - z * z);
                boxes.add(new Box(new Vec3(x-hx,y,z-hz), new Vec3(x+hx,y+height,z+hz)));
            }
            return List.copyOf(boxes);
        } catch (IOException error) { throw new UncheckedIOException(error); }
    }

    static CombatCollisionWorld.Hit trace(Vec3 start, Vec3 end, double radius) {
        double nearest = 2;
        CombatCollisionWorld.Hit result = null;
        double[] s = {start.x(),start.y(),start.z()}, d = {end.x()-start.x(),end.y()-start.y(),end.z()-start.z()};
        for (Box box : BOXES) {
            double[] min = {box.min.x()-radius,box.min.y()-radius,box.min.z()-radius};
            double[] max = {box.max.x()+radius,box.max.y()+radius,box.max.z()+radius};
            double enter = 0, leave = 1;
            Vec3 normal = null;
            for (int axis = 0; axis < 3; axis++) {
                if (Math.abs(d[axis]) < 1e-10) {
                    if (s[axis] < min[axis] || s[axis] > max[axis]) { leave = -1; break; }
                    continue;
                }
                double a = (min[axis]-s[axis])/d[axis], b = (max[axis]-s[axis])/d[axis];
                double near = Math.min(a,b);
                if (near >= enter) {
                    enter = near;
                    double sign = d[axis] > 0 ? -1 : 1;
                    normal = new Vec3(axis == 0 ? sign : 0,axis == 1 ? sign : 0,axis == 2 ? sign : 0);
                }
                leave = Math.min(leave,Math.max(a,b));
            }
            if (normal != null && enter <= leave && enter < nearest) {
                nearest = enter;
                result = new CombatCollisionWorld.Hit(start.add(end.subtract(start).scale(enter)),normal,enter);
            }
        }
        return result;
    }

    static Vec3 move(Vec3 start, Vec3 end, boolean elite) {
        // Use a conservative world-axis envelope for the rotated body collider.
        double radius = elite ? 1.72 : 1.02;
        Vec3 position = start, remaining = end.subtract(start);
        for (int i = 0; i < 3 && remaining.lengthSq() > 1e-10; i++) {
            var hit = trace(position, position.add(remaining), radius);
            if (hit == null) return position.add(remaining);
            position = hit.position().add(hit.normal().scale(0.001));
            remaining = remaining.scale(1-hit.fraction());
            remaining = remaining.subtract(hit.normal().scale(Math.min(0,remaining.dot(hit.normal()))));
        }
        return position;
    }
}

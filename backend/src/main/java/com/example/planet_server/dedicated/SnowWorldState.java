package com.example.planet_server.dedicated;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.zip.GZIPOutputStream;

import com.fasterxml.jackson.databind.JsonNode;

final class SnowWorldState {
    static final int CHUNK_COUNT = 20;
    static final int RESOLUTION = 1024;
    static final int ALGORITHM_VERSION = 2;
    private static final double PLANET_RADIUS = 500;
    private static final double MAX_TRAIL_RADIUS = 64;
    private static final double MAX_TRAIL_DISTANCE = 100;
    private static final double HARDNESS = 0.92;
    private static final double SUBDIVISION_RATIO = 0.25;
    private static final int[][] FACES = {
        {0,11,5},{0,5,1},{0,1,7},{0,7,10},{0,10,11},
        {1,5,9},{5,11,4},{11,10,2},{10,7,6},{7,1,8},
        {3,9,4},{3,4,2},{3,2,6},{3,6,8},{3,8,9},
        {4,9,5},{2,4,11},{6,2,10},{8,6,7},{9,8,1}
    };
    private static final double[][] CORNERS = makeCorners();
    private static final double[][] INVERSES = makeInverses();
    private final byte[][] chunks = new byte[CHUNK_COUNT][];
    private final long[] revisions = new long[CHUNK_COUNT];
    private final Set<String> recentEvents = new HashSet<>();
    private final java.util.ArrayDeque<String> recentOrder = new java.util.ArrayDeque<>();
    private final Map<Integer, CachedSnapshot> snapshotCache = new HashMap<>();

    private record CachedSnapshot(long revision, Map<String, Object> payload) {}

    record Point(double x, double y, double z) {
        double length() { return Math.sqrt(x*x + y*y + z*z); }
        double distance(Point other) {
            return Math.sqrt(Math.pow(x-other.x, 2) + Math.pow(y-other.y, 2) + Math.pow(z-other.z, 2));
        }
    }

    record Applied(String id, Point from, Point to, double radius, Map<Integer, Long> revisions, boolean duplicate) {}
    record RestoreArea(Point center, double radius) {}

    boolean alreadyApplied(String playerId, String id) {
        return recentEvents.contains(playerId + ":" + id);
    }

    static Point point(JsonNode node) {
        if (node == null || !node.isObject()) return null;
        double x = node.path("x").asDouble(Double.NaN);
        double y = node.path("y").asDouble(Double.NaN);
        double z = node.path("z").asDouble(Double.NaN);
        return Double.isFinite(x) && Double.isFinite(y) && Double.isFinite(z) ? new Point(x, y, z) : null;
    }

    Applied apply(String playerId, JsonNode data, Point snowballPosition) {
        if (rejectionReason(data, snowballPosition) != null) return null;
        String id = data.path("id").asText("");
        Point from = point(data.path("from"));
        Point to = point(data.path("to"));
        double radius = data.path("radius").asDouble(Double.NaN);
        String key = playerId + ":" + id;
        if (recentEvents.contains(key)) return new Applied(id, from, to, radius, Map.of(), true);
        recentEvents.add(key);
        recentOrder.addLast(key);
        if (recentOrder.size() > 4096) recentEvents.remove(recentOrder.removeFirst());

        Set<Integer> changed = new HashSet<>();
        double distance = from.distance(to);
        int steps = Math.max(1, (int) Math.ceil(distance / Math.max(0.001, radius * SUBDIVISION_RATIO)));
        for (int i = 0; i <= steps; i++) {
            double t = (double) i / steps;
            stampPoint(new Point(
                from.x + (to.x - from.x) * t,
                from.y + (to.y - from.y) * t,
                from.z + (to.z - from.z) * t), radius, changed, false);
        }
        Map<Integer, Long> appliedRevisions = new HashMap<>();
        for (int chunkId : changed) appliedRevisions.put(chunkId, ++revisions[chunkId]);
        return new Applied(id, from, to, radius, Map.copyOf(appliedRevisions), false);
    }

    String rejectionReason(JsonNode data, Point snowballPosition) {
        if (data == null || snowballPosition == null) return "missing_position";
        String id = data.path("id").asText("");
        Point from = point(data.path("from"));
        Point to = point(data.path("to"));
        double radius = data.path("radius").asDouble(Double.NaN);
        if (id.isBlank() || id.length() > 100 || from == null || to == null) return "invalid_payload";
        if (!Double.isFinite(radius) || radius < 0.1 || radius > MAX_TRAIL_RADIUS) return "radius_limit";
        double maxContinuousDistance = Math.min(MAX_TRAIL_DISTANCE, Math.max(25, radius * 8));
        if (from.distance(to) > maxContinuousDistance) return "segment_distance";
        if (to.distance(snowballPosition) > radius + 10) return "snowball_position";
        if (from.length() < 400 || from.length() > PLANET_RADIUS + 100 + radius
                || to.length() < 400 || to.length() > PLANET_RADIUS + 100 + radius) return "planet_radius";
        return null;
    }

    Map<Integer, Long> restoreAreas(java.util.List<RestoreArea> areas) {
        Set<Integer> changed = new HashSet<>();
        for (RestoreArea area : areas) stampPoint(area.center(), area.radius(), changed, true);
        Map<Integer, Long> appliedRevisions = new HashMap<>();
        for (int chunkId : changed) appliedRevisions.put(chunkId, ++revisions[chunkId]);
        return Map.copyOf(appliedRevisions);
    }

    Map<String, Object> snapshot(int chunkId) {
        if (chunkId < 0 || chunkId >= CHUNK_COUNT) return Map.of();
        CachedSnapshot cached = snapshotCache.get(chunkId);
        if (cached != null && cached.revision() == revisions[chunkId]) return cached.payload();
        byte[] chunk = chunks[chunkId];
        if (chunk == null) return Map.of(
            "chunkId", chunkId, "revision", revisions[chunkId],
            "algorithmVersion", ALGORITHM_VERSION, "allSnow", true);
        try {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            try (GZIPOutputStream zip = new GZIPOutputStream(bytes)) { zip.write(chunk); }
            Map<String, Object> payload = Map.of(
                "chunkId", chunkId, "revision", revisions[chunkId],
                "algorithmVersion", ALGORITHM_VERSION, "encoding", "gzip-base64",
                "data", Base64.getEncoder().encodeToString(bytes.toByteArray()));
            snapshotCache.put(chunkId, new CachedSnapshot(revisions[chunkId], payload));
            return payload;
        } catch (IOException error) {
            throw new IllegalStateException("Snow snapshot compression failed", error);
        }
    }

    private void stampPoint(Point point, double radius, Set<Integer> changed, boolean restore) {
        double length = point.length();
        if (length < 1e-8) return;
        double sx = point.x / length, sy = point.y / length, sz = point.z / length;
        double[] bary = new double[3];
        double angularRadius = radius / PLANET_RADIUS;
        double innerAngle = angularRadius * HARDNESS;
        double cosInner = Math.cos(Math.min(Math.PI, innerAngle));
        double halfRange = angularRadius * 2;
        for (int face = 0; face < CHUNK_COUNT; face++) {
            if (!baryForFace(face, sx, sy, sz, bary)) continue;
            if (bary[0] < -halfRange || bary[1] < -halfRange || bary[2] < -halfRange) continue;
            int xMin = Math.max(0, (int) Math.floor(Math.max(0, bary[1] - halfRange) * RESOLUTION));
            int xMax = Math.min(RESOLUTION - 1, (int) Math.ceil(Math.min(1, bary[1] + halfRange) * RESOLUTION));
            int yMin = Math.max(0, (int) Math.floor(Math.max(0, bary[2] - halfRange) * RESOLUTION));
            int yMax = Math.min(RESOLUTION - 1, (int) Math.ceil(Math.min(1, bary[2] + halfRange) * RESOLUTION));
            double[] a = CORNERS[FACES[face][0]];
            double[] b = CORNERS[FACES[face][1]];
            double[] c = CORNERS[FACES[face][2]];
            double cosThreshold = Math.cos(angularRadius);
            byte[] chunk = chunks[face];
            if (restore && chunk == null) continue;
            for (int y = yMin; y <= yMax; y++) {
                double k = (y + 0.5) / RESOLUTION;
                for (int x = xMin; x <= xMax; x++) {
                    int index = y * RESOLUTION + x;
                    if (chunk != null && (restore ? (chunk[index] & 255) == 255 : chunk[index] == 0)) continue;
                    double j = (x + 0.5) / RESOLUTION;
                    double h = 1 - j - k;
                    if (h < 0) continue;
                    double dx = a[0]*h + b[0]*j + c[0]*k;
                    double dy = a[1]*h + b[1]*j + c[1]*k;
                    double dz = a[2]*h + b[2]*j + c[2]*k;
                    double cosine = (dx*sx + dy*sy + dz*sz) / Math.sqrt(dx*dx + dy*dy + dz*dz);
                    if (cosine < cosThreshold) continue;
                    int target;
                    if (restore) {
                        target = 255;
                    } else {
                        double erase = 0;
                        if (innerAngle < Math.PI && cosine <= cosInner + 1e-12) {
                            double normalizedDistance = Math.acos(Math.min(1, cosine)) / angularRadius;
                            erase = normalizedDistance <= HARDNESS ? 0
                                : Math.pow((normalizedDistance - HARDNESS) / (1 - HARDNESS), 2)
                                * (3 - 2 * ((normalizedDistance - HARDNESS) / (1 - HARDNESS)));
                        }
                        target = (int) (erase * 255);
                    }
                    if (chunk == null) {
                        chunk = new byte[RESOLUTION * RESOLUTION];
                        Arrays.fill(chunk, (byte) 255);
                        chunks[face] = chunk;
                    }
                    if (restore ? (chunk[index] & 255) < target : (chunk[index] & 255) > target) {
                        chunk[index] = (byte) target;
                        changed.add(face);
                    }
                }
            }
        }
    }

    private static boolean baryForFace(int face, double x, double y, double z, double[] bary) {
        double[] m = INVERSES[face];
        double a = m[0]*x + m[1]*y + m[2]*z;
        double b = m[3]*x + m[4]*y + m[5]*z;
        double c = m[6]*x + m[7]*y + m[8]*z;
        double sum = a + b + c;
        if (sum <= 0) return false;
        bary[0] = a / sum; bary[1] = b / sum; bary[2] = c / sum;
        return true;
    }

    private static double[][] makeCorners() {
        double t = (1 + Math.sqrt(5)) / 2;
        double[][] result = {
            {-1,t,0},{1,t,0},{-1,-t,0},{1,-t,0},
            {0,-1,t},{0,1,t},{0,-1,-t},{0,1,-t},
            {t,0,-1},{t,0,1},{-t,0,-1},{-t,0,1}
        };
        double scale = 1 / Math.hypot(1, t);
        for (double[] corner : result) for (int i = 0; i < 3; i++) corner[i] *= scale;
        return result;
    }

    private static double[][] makeInverses() {
        double[][] result = new double[CHUNK_COUNT][9];
        for (int i = 0; i < CHUNK_COUNT; i++) {
            double[] a = CORNERS[FACES[i][0]], b = CORNERS[FACES[i][1]], c = CORNERS[FACES[i][2]];
            double[] bc = cross(b, c), ca = cross(c, a), ab = cross(a, b);
            double det = dot(a, bc);
            for (int n = 0; n < 3; n++) {
                result[i][n] = bc[n] / det;
                result[i][n+3] = ca[n] / det;
                result[i][n+6] = ab[n] / det;
            }
        }
        return result;
    }

    private static double[] cross(double[] a, double[] b) {
        return new double[] {a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]};
    }
    private static double dot(double[] a, double[] b) { return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]; }
}

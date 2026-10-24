package com.example.planet_server.dedicated;

import com.example.planet_server.dedicated.DedicatedRoomRuntime.Vec3;

// 원본 삼각형 순서를 별도 색인으로 보존하는 불변 지형 BVH
final class TriangleBvh {
    private static final int LEAF_SIZE = 16;
    private final float[] vertices;
    private final int[] order;
    private final Node root;
    private record Node(double[] min, double[] max, int begin, int end, Node left, Node right) {}
    static final class Query {
        final Vec3 start, direction;
        double nearest = 1.000001;
        int tile = Integer.MAX_VALUE, triangle = Integer.MAX_VALUE;
        double nx, ny, nz;
        int tested;
        Query(Vec3 start, Vec3 end) { this.start = start; this.direction = end.subtract(start); }
        CombatCollisionWorld.Hit hit() {
            if (tile == Integer.MAX_VALUE) return null;
            Vec3 normal = new Vec3(nx, ny, nz).normalizeOrDefault(new Vec3(0, 1, 0));
            if (normal.dot(direction) > 0) normal = normal.scale(-1);
            return new CombatCollisionWorld.Hit(start.add(direction.scale(nearest)), normal, nearest);
        }
    }
    TriangleBvh(float[] vertices) {
        if (vertices.length % 9 != 0) throw new IllegalArgumentException("Invalid triangle buffer");
        this.vertices = vertices;
        order = new int[vertices.length / 9];
        for (int i = 0; i < order.length; i++) order[i] = i;
        root = order.length == 0 ? null : build(0, order.length);
    }
    private double center(int triangle, int axis) {
        int i = triangle * 9 + axis;
        return (double) vertices[i] + vertices[i + 3] + vertices[i + 6];
    }
    private void partition(int begin, int end, int middle, int axis) {
        int low = begin, high = end - 1;
        while (low < high) {
            double pivot = center(order[(low + high) >>> 1], axis);
            int left = low, right = high;
            while (left <= right) {
                while (center(order[left], axis) < pivot) left++;
                while (center(order[right], axis) > pivot) right--;
                if (left <= right) { int swap = order[left]; order[left++] = order[right]; order[right--] = swap; }
            }
            if (middle <= right) high = right;
            else if (middle >= left) low = left;
            else break;
        }
    }
    private Node build(int begin, int end) {
        double[] min = {Double.POSITIVE_INFINITY, Double.POSITIVE_INFINITY, Double.POSITIVE_INFINITY};
        double[] max = {Double.NEGATIVE_INFINITY, Double.NEGATIVE_INFINITY, Double.NEGATIVE_INFINITY};
        for (int n = begin; n < end; n++) for (int corner = 0; corner < 3; corner++) for (int a = 0; a < 3; a++) {
            double value = vertices[order[n] * 9 + corner * 3 + a];
            min[a] = Math.min(min[a], value); max[a] = Math.max(max[a], value);
        }
        if (end - begin <= LEAF_SIZE) return new Node(min, max, begin, end, null, null);
        int axis = 0;
        for (int a = 1; a < 3; a++) if (max[a] - min[a] > max[axis] - min[axis]) axis = a;
        int middle = (begin + end) >>> 1;
        partition(begin, end, middle, axis);
        return new Node(min, max, begin, end, build(begin, middle), build(middle, end));
    }
    void trace(Query query, int tile) { if (root != null) visit(root, query, tile); }
    private boolean intersects(Node node, Query query) {
        double near = 0, far = Math.min(1, query.nearest);
        for (int axis = 0; axis < 3; axis++) {
            double origin = axis == 0 ? query.start.x() : axis == 1 ? query.start.y() : query.start.z();
            double direction = axis == 0 ? query.direction.x() : axis == 1 ? query.direction.y() : query.direction.z();
            if (direction == 0) { if (origin < node.min[axis] || origin > node.max[axis]) return false; }
            else {
                double t1 = (node.min[axis] - origin) / direction, t2 = (node.max[axis] - origin) / direction;
                near = Math.max(near, Math.min(t1, t2)); far = Math.min(far, Math.max(t1, t2));
                if (near > far + 1e-12) return false;
            }
        }
        return true;
    }
    private void visit(Node node, Query q, int tile) {
        if (!intersects(node, q)) return;
        if (node.left != null) { visit(node.left, q, tile); visit(node.right, q, tile); return; }
        for (int n = node.begin; n < node.end; n++) {
            q.tested++;
            int triangle = order[n], i = triangle * 9;
            double ax=vertices[i], ay=vertices[i+1], az=vertices[i+2];
            double e1x=(double)vertices[i+3]-ax, e1y=(double)vertices[i+4]-ay, e1z=(double)vertices[i+5]-az;
            double e2x=(double)vertices[i+6]-ax, e2y=(double)vertices[i+7]-ay, e2z=(double)vertices[i+8]-az;
            double px=q.direction.y()*e2z-q.direction.z()*e2y, py=q.direction.z()*e2x-q.direction.x()*e2z, pz=q.direction.x()*e2y-q.direction.y()*e2x;
            double determinant=e1x*px+e1y*py+e1z*pz;
            if (Math.abs(determinant)<1e-9) continue;
            double ox=q.start.x()-ax, oy=q.start.y()-ay, oz=q.start.z()-az;
            double u=(ox*px+oy*py+oz*pz)/determinant;
            if (u<0 || u>1) continue;
            double qx=oy*e1z-oz*e1y, qy=oz*e1x-ox*e1z, qz=ox*e1y-oy*e1x;
            double w=(q.direction.x()*qx+q.direction.y()*qy+q.direction.z()*qz)/determinant;
            if (w<0 || u+w>1) continue;
            double fraction=(e2x*qx+e2y*qy+e2z*qz)/determinant;
            if (fraction<0 || fraction>1 || fraction>q.nearest) continue;
            if (fraction==q.nearest && (tile>q.tile || (tile==q.tile && triangle>=q.triangle))) continue;
            q.nearest=fraction; q.tile=tile; q.triangle=triangle;
            q.nx=e1y*e2z-e1z*e2y; q.ny=e1z*e2x-e1x*e2z; q.nz=e1x*e2y-e1y*e2x;
        }
    }
}

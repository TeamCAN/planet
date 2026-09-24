// Exercise the actual trail component with a flat ground/biome probe and simulated frames.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');
const THREE = require('three');
const root = path.resolve(__dirname, '..');
const sourcePath = process.argv[2] || path.join(root, 'features/snowball/SnowballSkidMarks.tsx');
function compile(file, resolve) {
    const code = ts.transpile(fs.readFileSync(file, 'utf8'), {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
    });
    const exports = {};
    new Function('require', 'exports', code)(resolve, exports);
    return exports;
}

function simulate(points, radius, biomeAt = () => 0, slope = [0, 0], waitSeconds = 0) {
    const groundHeight = slope.some(value => value !== 0) ? 550 : 500;
    let frame, mesh;
    const cleanups = [];
    const modules = {
        react: { useRef: value => ({ current: value }), useEffect: f => cleanups.push(f()) },
        'react/jsx-runtime': { jsx: () => null },
        '@react-three/fiber': { useFrame: f => { frame = f; } },
        '@react-three/rapier': { useRapier: () => ({ world: {} }) },
        three: { ...THREE, Mesh: class extends THREE.Mesh {
            constructor(...args) { super(...args); mesh = this; }
        } },
        '@/global/constants': { COLLISION_GROUPS: { GROUND_RAY_FILTER: 0 } },
        '@/global/utils/PhysicsService': { PhysicsService: {
            getSurfaceInfo: (_world, origin, direction, maxDistance) => {
                const height = origin.y - groundHeight - slope[0] * origin.x - slope[1] * origin.z;
                const denominator = direction.y - slope[0] * direction.x - slope[1] * direction.z;
                const distance = -height / denominator;
                if (distance < 0 || distance > maxDistance) return null;
                return { hitPoint: origin.clone().addScaledVector(direction, distance),
                    hitNormal: new THREE.Vector3(-slope[0], 1, -slope[1]).normalize() };
            },
        } },
        '@/features/planet/renderLayers': { WATER_DEPTH_EXCLUDED_LAYER: 28 },
        '@/features/graphic/visualPalette': { snowGlobePalette: { snow: '#edf4f7' } },
        '@/features/biome/types': { BiomeId: { Snow: 0, Rock: 1, Ice: 2, Underwater: 3, Island: 4 } },
        '@/features/planet/Geometry': { default: class { snowyPlanetGeometry = []; } },
        '@/features/planet/terrainSurfaceIndex': { TerrainSurfaceIndex: class {
            sample(x, y, z) {
                const scale = groundHeight / (y - slope[0] * x - slope[1] * z);
                const position = [x * scale, y * scale, z * scale];
                return { biomeId: biomeAt(position[0], position[2]), position,
                    triangleRef: 0,
                    normal: new THREE.Vector3(-slope[0], 1, -slope[1]).normalize().toArray() };
            }
            getTriangle() {
                return [[-100, groundHeight - 100 * slope[0] - 100 * slope[1], -100],
                    [100, groundHeight + 100 * slope[0] - 100 * slope[1], -100],
                    [0, groundHeight + 100 * slope[1], 100]];
            }
        } },
        '@/features/planet/constants': { planetSettings: { radius: 500, seaLevel: -7.5 } },
        './createSnowTrailSurfaceMaterial': { createSnowTrailSurfaceMaterial: map => ({
            material: new THREE.MeshStandardMaterial({ map, opacity: 0.78 }), time: { value: 0 },
        }) },
        './snowTrailCorner': compile(path.join(root, 'features/snowball/snowTrailCorner.ts'), require),
        './clipTrailToTerrain': compile(path.join(root, 'features/snowball/clipTrailToTerrain.ts'), id => {
            if (id === 'three') return THREE;
            throw new Error(`Unexpected clip dependency ${id}`);
        }),
    };
    const Component = compile(sourcePath, id => {
        assert(id in modules, `Unexpected dependency ${id}`);
        return modules[id];
    }).default;
    const ball = { targetPosition: new THREE.Vector3(), radius, isAirborne: false };
    Component({ snowballRef: { current: ball }, enabled: true });
    points.forEach(([x, z], index) => {
        ball.targetPosition.set(x, groundHeight + radius + slope[0] * x + slope[1] * z, z);
        frame({ clock: { elapsedTime: 1 + index / 60 } });
    });
    if (waitSeconds > 0) frame({ clock: { elapsedTime: 1 + (points.length - 1) / 60 + waitSeconds } });
    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position');
    const indices = geometry.getIndex();
    const color = geometry.getAttribute('color');
    const uv = geometry.getAttribute('uv');
    let folded = 0;
    const triangles = [];
    for (let i = 0; i < geometry.drawRange.count; i += 3) {
        const ia = indices.getX(i), ib = indices.getX(i + 1), ic = indices.getX(i + 2);
        const a = new THREE.Vector3().fromBufferAttribute(position, ia);
        const b = new THREE.Vector3().fromBufferAttribute(position, ib);
        const c = new THREE.Vector3().fromBufferAttribute(position, ic);
        const area = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).y;
        if (area < -1e-6) folded++;
        triangles.push({ a, b, c, alpha: [color.getW(ia), color.getW(ib), color.getW(ic)],
            uv: [ia, ib, ic].map(index => [uv.getX(index), uv.getY(index)]) });
    }
    const texture = mesh.material.map.image;
    cleanups.forEach(f => f?.());
    return { folded, triangles, texture, visible: mesh.visible };
}

function peakCornerAlpha({ triangles, texture }, radius) {
    let peak = 0;
    for (let ix = 0; ix < 37; ix++) for (let iz = 0; iz < 37; iz++) {
        const x = 0.65 + ((ix + 0.37) / 37 * 2 - 1) * radius;
        const z = ((iz + 0.29) / 37 * 2 - 1) * radius;
        let opacity = 0;
        for (const { a, b, c, alpha, uv } of triangles) {
            const denominator = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
            if (Math.abs(denominator) < 1e-9) continue;
            const wa = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / denominator;
            const wb = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / denominator;
            const wc = 1 - wa - wb;
            if (Math.min(wa, wb, wc) < 0) continue;
            const weights = [wa, wb, wc];
            const u = weights.reduce((sum, w, i) => sum + w * uv[i][0], 0);
            const v = weights.reduce((sum, w, i) => sum + w * uv[i][1], 0);
            const tx = Math.max(0, Math.min(texture.width - 1, Math.floor(u * texture.width)));
            const ty = Math.floor(((v % 1 + 1) % 1) * texture.height);
            const texAlpha = texture.data[(ty * texture.width + tx) * 4 + 3] / 255;
            const vertexAlpha = weights.reduce((sum, w, i) => sum + w * alpha[i], 0);
            const layer = texAlpha * vertexAlpha * 0.78;
            opacity = layer + opacity * (1 - layer);
        }
        peak = Math.max(peak, opacity);
    }
    return peak;
}

const line = Array.from({ length: 60 }, (_, i) => [i * 0.35 - 20, 0]);
const corner = [...line, ...Array.from({ length: 60 }, (_, i) => [0.65, (i + 1) * 0.35])];
const reverse = [...line, ...line.slice().reverse()];
const arc = Array.from({ length: 140 }, (_, i) => {
    const angle = i * 0.025;
    return [14 * Math.sin(angle), 14 * (1 - Math.cos(angle))];
});
let failures = 0;
for (const radius of [0.6, 1.5, 3]) {
    for (const [name, points] of Object.entries({ line, corner, reverse, arc })) {
        const result = simulate(points, radius);
        console.log(`${name}, radius=${radius}: triangles=${result.triangles.length}, folded=${result.folded}`);
        if (name === 'corner') {
            const peak = peakCornerAlpha(result, radius);
            console.log(`  peak composited alpha near corner: ${peak.toFixed(3)}`);
            assert(peak < 0.6, 'Corner overlap must not build up a dark patch');
        }
        if (result.folded || result.triangles.length === 0) failures++;
    }
}
for (const biome of [1, 2, 3]) {
    const excluded = simulate(corner, 1.5, () => biome);
    assert.equal(excluded.triangles.length, 0, 'Rock/ice/water must not receive trail triangles');
}
assert(simulate(line, 1.5, () => 4).triangles.length > 0,
    'Snow-covered islands must still receive trails');
const expiredTrail = simulate(line, 1.5, () => 0, [0, 0], 60);
assert.equal(expiredTrail.triangles.length, 0, 'Expired segments must leave the index buffer');
assert.equal(expiredTrail.visible, false, 'Expired trail mesh must not render');

const crossing = Array.from({ length: 80 }, (_, i) => [i * 0.25 - 10, 0]);
const exitingSnow = simulate(crossing, 1.5, x => x < 0 ? 0 : 1);
assert(exitingSnow.triangles.length > 0);
const lastX = Math.max(...exitingSnow.triangles.flatMap(t => [t.a.x, t.b.x, t.c.x]));
assert(lastX < 0, 'The trail must stop before reaching non-snow terrain');
const nearEnd = exitingSnow.triangles.flatMap(t => [
    [t.a.x, t.alpha[0]], [t.b.x, t.alpha[1]], [t.c.x, t.alpha[2]],
]).filter(([x]) => x > lastX - 0.15).map(([, alpha]) => alpha);
const beforeEnd = exitingSnow.triangles.flatMap(t => [
    [t.a.x, t.alpha[0]], [t.b.x, t.alpha[1]], [t.c.x, t.alpha[2]],
]).filter(([x]) => x > lastX - 2 && x < lastX - 1).map(([, alpha]) => alpha);
assert(Math.max(...nearEnd) < Math.max(...beforeEnd) * 0.6,
    'The last snow section must fade out at a biome boundary');
const enteringSnow = simulate(crossing, 1.5, x => x > 0 ? 0 : 1);
assert(enteringSnow.triangles.length > 0, 'The trail must restart after entering snow');
const firstX = Math.min(...enteringSnow.triangles.flatMap(t => [t.a.x, t.b.x, t.c.x]));
assert(firstX > 0, 'The new trail must not extend onto non-snow terrain');
const enteringVertices = enteringSnow.triangles.flatMap(t => [
    [t.a.x, t.alpha[0]], [t.b.x, t.alpha[1]], [t.c.x, t.alpha[2]],
]);
const nearStart = enteringVertices.filter(([x]) => x < firstX + 0.15).map(([, alpha]) => alpha);
const afterStart = enteringVertices.filter(([x]) => x > firstX + 1 && x < firstX + 2)
    .map(([, alpha]) => alpha);
assert(Math.max(...nearStart) < Math.max(...afterStart) * 0.6,
    'The new snow trail must fade in after a biome boundary');
assert.equal(failures, 0, 'A turn must not emit folded triangles');
const mountainPath = Array.from({ length: 60 }, (_, i) => [0, i * 0.35]);
for (const slope of [[1.5, 0], [3.5, 0], [0, 1.5]]) {
    const result = simulate(mountainPath, 3, () => 0, slope);
    assert(result.triangles.length > 500, `Slope ${slope}: trail must stay connected`);
    assert.equal(result.folded, 0, `Slope ${slope}: no backward faces`);
    for (const triangle of result.triangles) for (const p of [triangle.a, triangle.b, triangle.c]) {
        const height = (p.y - 550 - slope[0] * p.x - slope[1] * p.z)
            / Math.hypot(slope[0], 1, slope[1]);
        assert(height > 0 && height < 0.05,
            'Trail relief must stay low enough to avoid visible triangular peaks');
    }
    console.log(`Mountain slope=${slope}: triangles=${result.triangles.length}, folded=${result.folded}`);
}
console.log('PASS: actual mesh generation, corner opacity, straight/corner/reversal/arc and ice/water exclusion');

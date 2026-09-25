import * as THREE from 'three';
import { BIOME_WEIGHTS_ATTRIBUTE } from '@/features/biome';

const CRACK_SCALE = 0.028;
const PLATE_MIN_LIFT = 0.16;
const PLATE_LIFT_VARIATION = 0.28;
const CRACK_BED_LIFT = 0.025;
const CRACK_SUBDIVISIONS = 2;
const CRACK_JUNCTION_SUBDIVISIONS = 5;
const CRACK_HALF_WIDTH = 0.32;
const ICE_WEIGHT_MIN = 0.25;
const ICE_DOMINANCE_MIN = 0;
const EDGE_FADE_DISTANCE = 3.2;

const ICE_COLOR = new THREE.Color('#245a76');
const EDGE_COLOR = new THREE.Color('#639eb4');
const CRACK_COLOR = new THREE.Color('#123f59');
const CRACK_SIDE_COLOR = new THREE.Color('#397e9a');
const EDGE_SIDE_COLOR = new THREE.Color('#65a8be');
const OUTER_SIDE_BOTTOM_OFFSET = -0.08;

interface CellInfo {
  key: string;
  lift: number;
  colorScale: number;
}

interface VertexInfo {
  position: THREE.Vector3;
  up: THREE.Vector3;
  cell: CellInfo | null;
  liftScale: number;
  edgeDistance: number;
  edgeStrength: number;
}

interface CrackSample {
  cell: THREE.Vector3;
  edgeDistance: number;
  edgeStrength: number;
}

interface BoundaryEdge {
  a: VertexInfo;
  b: VertexInfo;
  count: number;
}

export function buildIcePlateGeometry(source: THREE.BufferGeometry): THREE.BufferGeometry | null {
  const position = source.getAttribute('position') as THREE.BufferAttribute | undefined;
  const weights = source.getAttribute(BIOME_WEIGHTS_ATTRIBUTE) as THREE.BufferAttribute | undefined;
  if (!position || !weights) return null;

  const vertices = new Array<VertexInfo>(position.count);
  const vertexCache = new Map<string, VertexInfo>();
  const cellCache = new Map<string, CellInfo>();
  const boundaryEdges = new Map<string, BoundaryEdge>();
  const positions: number[] = [];
  const colors: number[] = [];
  const scratch = new THREE.Vector3();

  for (let index = 0; index < position.count; index++) {
    scratch.fromBufferAttribute(position, index);
    const vertexKey = getVertexKey(scratch);
    const cached = vertexCache.get(vertexKey);
    if (cached) {
      vertices[index] = cached;
      continue;
    }

    const snow = weights.getX(index);
    const rock = weights.getY(index);
    const ice = weights.getZ(index);
    const underwater = weights.getW(index);
    const competition = Math.max(snow, rock, underwater);
    const dominance = ice - competition;
    let cell: CellInfo | null = null;
    let liftScale = 0;
    let edgeDistance = Number.POSITIVE_INFINITY;
    let edgeStrength = 0;
    if (
      ice >= ICE_WEIGHT_MIN
      && dominance >= ICE_DOMINANCE_MIN
    ) {
      const sample = sampleCrackCell(scratch);
      const cellCoords = sample.cell;
      const cellKey = `${cellCoords.x},${cellCoords.y},${cellCoords.z}`;
      cell = cellCache.get(cellKey) ?? createCellInfo(cellKey, cellCoords);
      cellCache.set(cellKey, cell);
      liftScale = 1;
      edgeDistance = sample.edgeDistance;
      edgeStrength = sample.edgeStrength;
    }

    const info: VertexInfo = {
      position: scratch.clone(),
      up: scratch.clone().normalize(),
      cell,
      liftScale,
      edgeDistance,
      edgeStrength,
    };
    vertexCache.set(vertexKey, info);
    vertices[index] = info;
  }

  const triangleCount = Math.floor(position.count / 3);
  for (let triangle = 0; triangle < triangleCount; triangle++) {
    const a = vertices[triangle * 3];
    const b = vertices[triangle * 3 + 1];
    const c = vertices[triangle * 3 + 2];
    const iceVertexCount = Number(Boolean(a.cell)) + Number(Boolean(b.cell)) + Number(Boolean(c.cell));
    if (iceVertexCount === 0) continue;
    if (iceVertexCount < 3) continue;
    appendPlateTriangle(a, b, c, 0, positions, colors, cellCache);
    collectBoundaryEdge(boundaryEdges, a, b);
    collectBoundaryEdge(boundaryEdges, b, c);
    collectBoundaryEdge(boundaryEdges, c, a);
  }

  for (const edge of boundaryEdges.values()) {
    if (edge.count === 1) appendOuterSide(edge.a, edge.b, positions, colors, cellCache);
  }

  if (positions.length === 0) return null;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function collectBoundaryEdge(edges: Map<string, BoundaryEdge>, a: VertexInfo, b: VertexInfo): void {
  const aKey = getVertexKey(a.position);
  const bKey = getVertexKey(b.position);
  const key = aKey < bKey ? `${aKey}|${bKey}` : `${bKey}|${aKey}`;
  const edge = edges.get(key);
  if (edge) edge.count += 1;
  else edges.set(key, { a, b, count: 1 });
}

function appendOuterSide(
  a: VertexInfo,
  b: VertexInfo,
  positions: number[],
  colors: number[],
  cellCache: Map<string, CellInfo>,
): void {
  const segments = Math.max(1, Math.ceil(a.position.distanceTo(b.position) / 1.5));
  for (let index = 0; index < segments; index++) {
    const start = index === 0 ? a : createInterpolatedVertex(a, b, index / segments, cellCache);
    const end = index + 1 === segments ? b : createInterpolatedVertex(a, b, (index + 1) / segments, cellCache);
    if (!start.cell || !end.cell) continue;
    const startTop = offsetPlateVertex(start, start.cell.lift);
    const endTop = offsetPlateVertex(end, end.cell.lift);
    const startBottom = offsetVertex(start, OUTER_SIDE_BOTTOM_OFFSET);
    const endBottom = offsetVertex(end, OUTER_SIDE_BOTTOM_OFFSET);
    pushTriangleGradient(
      positions, colors, startTop, startBottom, endBottom,
      EDGE_SIDE_COLOR, CRACK_SIDE_COLOR, CRACK_SIDE_COLOR,
    );
    pushTriangleGradient(
      positions, colors, startTop, endBottom, endTop,
      EDGE_SIDE_COLOR, CRACK_SIDE_COLOR, EDGE_SIDE_COLOR,
    );
  }
}

function appendPlateTriangle(
  a: VertexInfo,
  b: VertexInfo,
  c: VertexInfo,
  depth: number,
  positions: number[],
  colors: number[],
  cellCache: Map<string, CellInfo>,
): void {
  const sameCell = a.cell?.key === b.cell?.key && a.cell?.key === c.cell?.key;
  if (sameCell && a.cell) {
    pushTriangleGradient(
      positions,
      colors,
      offsetPlateVertex(a, a.cell.lift),
      offsetPlateVertex(b, a.cell.lift),
      offsetPlateVertex(c, a.cell.lift),
      plateVertexColor(a),
      plateVertexColor(b),
      plateVertexColor(c),
    );
    return;
  }

  const distinctCellCount = new Set([a.cell?.key, b.cell?.key, c.cell?.key]).size;
  const needsJunctionRefinement = distinctCellCount === 3 && depth < CRACK_JUNCTION_SUBDIVISIONS;
  if (depth < CRACK_SUBDIVISIONS || needsJunctionRefinement) {
    const ab = createMidpointVertex(a, b, cellCache);
    const bc = createMidpointVertex(b, c, cellCache);
    const ca = createMidpointVertex(c, a, cellCache);
    appendPlateTriangle(a, ab, ca, depth + 1, positions, colors, cellCache);
    appendPlateTriangle(ab, b, bc, depth + 1, positions, colors, cellCache);
    appendPlateTriangle(ca, bc, c, depth + 1, positions, colors, cellCache);
    appendPlateTriangle(ab, bc, ca, depth + 1, positions, colors, cellCache);
    return;
  }

  if (a.cell?.key === b.cell?.key && a.cell?.key !== c.cell?.key) {
    appendLinearCrack(a, b, c, positions, colors, cellCache);
  } else if (b.cell?.key === c.cell?.key && b.cell?.key !== a.cell?.key) {
    appendLinearCrack(b, c, a, positions, colors, cellCache);
  } else if (c.cell?.key === a.cell?.key && c.cell?.key !== b.cell?.key) {
    appendLinearCrack(c, a, b, positions, colors, cellCache);
  } else {
    pushTriangle(
      positions,
      colors,
      offsetVertex(a, CRACK_BED_LIFT),
      offsetVertex(b, CRACK_BED_LIFT),
      offsetVertex(c, CRACK_BED_LIFT),
      CRACK_COLOR,
    );
  }
}

interface BoundaryPair {
  plate: VertexInfo;
  opposite: VertexInfo;
}

function appendLinearCrack(
  plateA: VertexInfo,
  plateB: VertexInfo,
  opposite: VertexInfo,
  positions: number[],
  colors: number[],
  cellCache: Map<string, CellInfo>,
): void {
  if (!plateA.cell || !opposite.cell) return;
  const boundaryA = findBoundaryPair(plateA, opposite, cellCache);
  const boundaryB = findBoundaryPair(plateB, opposite, cellCache);
  const plateColor = plateVertexColor(plateA);
  const oppositeColor = plateVertexColor(opposite);
  const plateEdgeColor = plateVertexColor(boundaryA.plate);
  const oppositeEdgeColor = plateVertexColor(boundaryA.opposite);

  pushQuadGradient(
    positions,
    colors,
    offsetPlateVertex(plateA, plateA.cell.lift),
    offsetPlateVertex(plateB, plateA.cell.lift),
    offsetPlateVertex(boundaryB.plate, plateA.cell.lift),
    offsetPlateVertex(boundaryA.plate, plateA.cell.lift),
    plateColor,
    plateEdgeColor,
  );
  pushTriangleGradient(
    positions,
    colors,
    offsetPlateVertex(opposite, opposite.cell.lift),
    offsetPlateVertex(boundaryA.opposite, opposite.cell.lift),
    offsetPlateVertex(boundaryB.opposite, opposite.cell.lift),
    oppositeColor,
    oppositeEdgeColor,
    oppositeEdgeColor,
  );
  pushQuad(
    positions,
    colors,
    offsetVertex(boundaryA.plate, CRACK_BED_LIFT),
    offsetVertex(boundaryB.plate, CRACK_BED_LIFT),
    offsetVertex(boundaryB.opposite, CRACK_BED_LIFT),
    offsetVertex(boundaryA.opposite, CRACK_BED_LIFT),
    CRACK_COLOR,
  );
  appendVerticalSide(boundaryA.plate, boundaryB.plate, plateA.cell, positions, colors);
  appendVerticalSide(boundaryB.opposite, boundaryA.opposite, opposite.cell, positions, colors);
}

function findBoundaryPair(
  plate: VertexInfo,
  opposite: VertexInfo,
  cellCache: Map<string, CellInfo>,
): BoundaryPair {
  let plateT = 0;
  let oppositeT = 1;
  for (let iteration = 0; iteration < 7; iteration++) {
    const middle = (plateT + oppositeT) * 0.5;
    const sample = createInterpolatedVertex(plate, opposite, middle, cellCache);
    if (sample.cell?.key === plate.cell?.key) plateT = middle;
    else oppositeT = middle;
  }

  const distance = plate.position.distanceTo(opposite.position);
  const variation = 0.72 + 0.28 * Math.sin(
    plate.position.x * 0.083 + plate.position.y * 0.057 + plate.position.z * 0.071,
  );
  const halfWidthT = Math.min(0.4, CRACK_HALF_WIDTH * variation / Math.max(distance, 0.001));
  const boundaryT = (plateT + oppositeT) * 0.5;
  return {
    plate: createInterpolatedVertex(plate, opposite, Math.max(0, boundaryT - halfWidthT), cellCache),
    opposite: createInterpolatedVertex(plate, opposite, Math.min(1, boundaryT + halfWidthT), cellCache),
  };
}

function appendVerticalSide(
  a: VertexInfo,
  b: VertexInfo,
  cell: CellInfo,
  positions: number[],
  colors: number[],
): void {
  const aTop = offsetPlateVertex(a, cell.lift);
  const bTop = offsetPlateVertex(b, cell.lift);
  const aBottom = offsetVertex(a, CRACK_BED_LIFT);
  const bBottom = offsetVertex(b, CRACK_BED_LIFT);
  pushQuadGradient(positions, colors, aTop, bTop, bBottom, aBottom, EDGE_SIDE_COLOR, CRACK_SIDE_COLOR);
}

function createInterpolatedVertex(
  a: VertexInfo,
  b: VertexInfo,
  t: number,
  cellCache: Map<string, CellInfo>,
): VertexInfo {
  const position = a.position.clone().lerp(b.position, t);
  const sample = sampleCrackCell(position);
  const cellCoords = sample.cell;
  const cellKey = `${cellCoords.x},${cellCoords.y},${cellCoords.z}`;
  const cell = cellCache.get(cellKey) ?? createCellInfo(cellKey, cellCoords);
  cellCache.set(cellKey, cell);
  return {
    position,
    up: position.clone().normalize(),
    cell,
    liftScale: THREE.MathUtils.lerp(a.liftScale, b.liftScale, t),
    edgeDistance: sample.edgeDistance,
    edgeStrength: sample.edgeStrength,
  };
}

function createMidpointVertex(
  a: VertexInfo,
  b: VertexInfo,
  cellCache: Map<string, CellInfo>,
): VertexInfo {
  const position = a.position.clone().add(b.position).multiplyScalar(0.5);
  const sample = sampleCrackCell(position);
  const cellCoords = sample.cell;
  const cellKey = `${cellCoords.x},${cellCoords.y},${cellCoords.z}`;
  const cell = cellCache.get(cellKey) ?? createCellInfo(cellKey, cellCoords);
  cellCache.set(cellKey, cell);
  return {
    position,
    up: position.clone().normalize(),
    cell,
    liftScale: (a.liftScale + b.liftScale) * 0.5,
    edgeDistance: sample.edgeDistance,
    edgeStrength: sample.edgeStrength,
  };
}

function createCellInfo(key: string, cell: THREE.Vector3): CellInfo {
  const random = hash31(cell.x + 17.1, cell.y - 9.7, cell.z + 31.3);
  return {
    key,
    lift: PLATE_MIN_LIFT + random * PLATE_LIFT_VARIATION,
    colorScale: 0.88 + random * 0.16,
  };
}

function sampleCrackCell(position: THREE.Vector3): CrackSample {
  const point = position.clone().multiplyScalar(CRACK_SCALE);
  const firstWarp = new THREE.Vector3(point.y, point.z, point.x)
    .multiplyScalar(1.7)
    .addScaledVector(new THREE.Vector3(point.z, point.x, point.y), 0.65);
  point.add(new THREE.Vector3(
    Math.sin(firstWarp.x),
    Math.sin(firstWarp.y),
    Math.sin(firstWarp.z),
  ).multiplyScalar(0.19));

  const secondWarp = new THREE.Vector3(point.z, point.x, point.y)
    .multiplyScalar(4.3)
    .addScaledVector(new THREE.Vector3(point.y, point.z, point.x), -2.1);
  point.add(new THREE.Vector3(
    Math.sin(secondWarp.x),
    Math.sin(secondWarp.y),
    Math.sin(secondWarp.z),
  ).multiplyScalar(0.045));

  const cellX = Math.floor(point.x);
  const cellY = Math.floor(point.y);
  const cellZ = Math.floor(point.z);
  const localX = point.x - cellX;
  const localY = point.y - cellY;
  const localZ = point.z - cellZ;
  let nearestDistance = Number.POSITIVE_INFINITY;
  let secondDistance = Number.POSITIVE_INFINITY;
  const nearest = new THREE.Vector3();
  const second = new THREE.Vector3();

  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        const candidateX = cellX + x;
        const candidateY = cellY + y;
        const candidateZ = cellZ + z;
        const random = hash33(candidateX, candidateY, candidateZ);
        const dx = x + random.x - localX;
        const dy = y + random.y - localY;
        const dz = z + random.z - localZ;
        const distance = dx * dx + dy * dy + dz * dz;
        if (distance < nearestDistance) {
          secondDistance = nearestDistance;
          second.copy(nearest);
          nearestDistance = distance;
          nearest.set(candidateX, candidateY, candidateZ);
        } else if (distance < secondDistance) {
          secondDistance = distance;
          second.set(candidateX, candidateY, candidateZ);
        }
      }
    }
  }

  const pairVariation = hash31(
    nearest.x + second.x + 23.1,
    nearest.y + second.y - 11.7,
    nearest.z + second.z + 47.3,
  );
  return {
    cell: nearest,
    edgeDistance: (Math.sqrt(secondDistance) - Math.sqrt(nearestDistance)) * 0.5 / CRACK_SCALE,
    edgeStrength: 0.2 + 0.8 * pairVariation * pairVariation,
  };
}

function plateVertexColor(vertex: VertexInfo): THREE.Color {
  const base = ICE_COLOR.clone().multiplyScalar(vertex.cell?.colorScale ?? 1);
  const edgeFade = 1 - THREE.MathUtils.smoothstep(vertex.edgeDistance, 0, EDGE_FADE_DISTANCE);
  return base.lerp(EDGE_COLOR, edgeFade * vertex.edgeStrength * 0.82);
}

function hash33(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(
    fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453),
    fract(Math.sin(x * 269.5 + y * 183.3 + z * 246.1) * 43758.5453),
    fract(Math.sin(x * 113.5 + y * 271.9 + z * 124.6) * 43758.5453),
  );
}

function hash31(x: number, y: number, z: number): number {
  return fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
}

function fract(value: number): number {
  return value - Math.floor(value);
}

function getVertexKey(position: THREE.Vector3): string {
  return `${position.x.toFixed(5)},${position.y.toFixed(5)},${position.z.toFixed(5)}`;
}

function offsetVertex(vertex: VertexInfo, amount: number): THREE.Vector3 {
  return vertex.position.clone().addScaledVector(vertex.up, amount);
}

function offsetPlateVertex(vertex: VertexInfo, amount: number): THREE.Vector3 {
  return offsetVertex(vertex, amount * vertex.liftScale);
}

function pushTriangle(
  positions: number[],
  colors: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  color: THREE.Color,
): void {
  positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let index = 0; index < 3; index++) colors.push(color.r, color.g, color.b);
}

function pushQuad(
  positions: number[],
  colors: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  d: THREE.Vector3,
  color: THREE.Color,
): void {
  pushTriangle(positions, colors, a, b, c, color);
  pushTriangle(positions, colors, a, c, d, color);
}

function pushTriangleGradient(
  positions: number[],
  colors: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  colorA: THREE.Color,
  colorB: THREE.Color,
  colorC: THREE.Color,
): void {
  positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  colors.push(
    colorA.r, colorA.g, colorA.b,
    colorB.r, colorB.g, colorB.b,
    colorC.r, colorC.g, colorC.b,
  );
}

function pushQuadGradient(
  positions: number[],
  colors: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  d: THREE.Vector3,
  nearColor: THREE.Color,
  farColor: THREE.Color,
): void {
  pushTriangleGradient(positions, colors, a, b, c, nearColor, nearColor, farColor);
  pushTriangleGradient(positions, colors, a, c, d, nearColor, farColor, farColor);
}

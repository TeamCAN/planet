import { createNoise3D } from 'simplex-noise';
import alea from 'alea';
import { sampleIcePatch } from '@/features/biome/iceField';
import { planetSettings } from './constants';

export const TERRAIN_ALGORITHM_VERSION = 15;
export const TERRAIN_ISLAND_ATTRIBUTE = 'terrainIsland';

export type TerrainNoise3D = (x: number, y: number, z: number) => number;

export interface TerrainSampleMetadata {
  isIsland: boolean;
}

type Direction = readonly [number, number, number];

interface LakeBasin {
  center: Direction;
  radius: number;
  boundaryOffset: number;
  lobes: readonly BasinLobe[];
  island?: IslandShape;
}

interface BasinLobe {
  center: Direction;
  radiusX: number;
  radiusY: number;
  tangent: Direction;
  bitangent: Direction;
  noiseOffset: number;
}

interface IslandShape {
  center: Direction;
  radius: number;
  height: number;
  noiseOffset: number;
}

const OCEAN_CENTER: Direction = [-0.548, 0.179, 0.817];
const OCEAN_ISLANDS: readonly IslandShape[] = [
  {
    center: normalizeDirection(-0.44, 0.24, 0.865),
    radius: 0.12,
    height: planetSettings.oceanIslandHeight * 1.1,
    noiseOffset: 31.4,
  },
  {
    center: normalizeDirection(-0.65, 0.1, 0.753),
    radius: 0.105,
    height: planetSettings.oceanIslandHeight * 0.9,
    noiseOffset: 67.2,
  },
  {
    center: normalizeDirection(-0.52, 0.32, 0.79),
    radius: 0.09,
    height: planetSettings.oceanIslandHeight * 0.8,
    noiseOffset: 103.8,
  },
];
const LAKE_BASINS = createLakeBasins();

export function createTerrainNoise(): TerrainNoise3D {
  return createNoise3D(alea(planetSettings.terrainSeed));
}

export function getTerrainSettingsCacheKey(): string {
  return `${TERRAIN_ALGORITHM_VERSION}:${JSON.stringify(planetSettings)}`;
}

export function sampleTerrainElevation(
  ux: number,
  uy: number,
  uz: number,
  noise3D: TerrainNoise3D,
  metadata?: TerrainSampleMetadata,
): number {
  const continentWarpScale = 1.15;
  const warpAmount = 0.28;
  const wx = ux + noise3D(
    ux * continentWarpScale + 17.3,
    uy * continentWarpScale - 9.1,
    uz * continentWarpScale + 4.7,
  ) * warpAmount;
  const wy = uy + noise3D(
    ux * continentWarpScale - 31.7,
    uy * continentWarpScale + 12.9,
    uz * continentWarpScale + 22.1,
  ) * warpAmount;
  const wz = uz + noise3D(
    ux * continentWarpScale + 8.4,
    uy * continentWarpScale + 27.6,
    uz * continentWarpScale - 18.2,
  ) * warpAmount;

  const continentPrimary = fbm(
    wx * planetSettings.continentFrequency,
    wy * planetSettings.continentFrequency,
    wz * planetSettings.continentFrequency,
    5,
    0.52,
    2.03,
    noise3D,
  );
  const oceanBoundaryNoise = fbm(
    ux * 3.4 + 14.2,
    uy * 3.4 - 7.8,
    uz * 3.4 + 31.6,
    3,
    0.5,
    2,
    noise3D,
  ) * 0.04;
  const oceanMask = sampleBasinMask(
    ux,
    uy,
    uz,
    OCEAN_CENTER,
    planetSettings.oceanAngularRadius,
    planetSettings.oceanShoreWidth,
    oceanBoundaryNoise,
  );
  let lakeMask = 0;
  let activeLake: LakeBasin | undefined;
  for (const lake of LAKE_BASINS) {
    const candidateMask = sampleLakeBasinMask(ux, uy, uz, lake, noise3D);
    if (candidateMask > lakeMask) {
      lakeMask = candidateMask;
      activeLake = lake;
    }
  }
  const waterMask = Math.max(oceanMask, lakeMask);
  const landMask = 1 - waterMask;
  const landElevation = planetSettings.seaLevel
    + planetSettings.coastalHeight
    + continentPrimary * 2.5;
  const baseWaterDepth = lerp(
    planetSettings.lakeFloorDepth,
    planetSettings.oceanFloorDepth,
    oceanMask,
  );
  const bathymetryNoise = waterMask > 0.001
    ? fbm(
        ux * planetSettings.bathymetryFrequency + 9.3,
        uy * planetSettings.bathymetryFrequency - 27.1,
        uz * planetSettings.bathymetryFrequency + 43.8,
        4,
        0.52,
        2.05,
        noise3D,
      )
    : 0;
  const waterDepth = baseWaterDepth * (
    1 + bathymetryNoise * planetSettings.bathymetryVariation
  ) * planetSettings.underwaterDepthScale;
  const islandUplift = sampleIslandUplift(
    ux,
    uy,
    uz,
    oceanMask,
    lakeMask,
    activeLake,
    waterDepth,
    noise3D,
  );
  const shoreTransition = smoothstep(0, planetSettings.shoreShelfStart, waterMask);
  const landSurfaceMask = 1 - shoreTransition;
  const depthProgress = Math.pow(
    smoothstep(planetSettings.shoreShelfStart, 1, waterMask),
    planetSettings.shoreDepthExponent,
  );
  const baseElevation = planetSettings.seaLevel
    + (landElevation - planetSettings.seaLevel) * (1 - shoreTransition)
    - waterDepth * depthProgress
    + islandUplift;
  const hills = fbm(
    wx * planetSettings.hillFrequency,
    wy * planetSettings.hillFrequency,
    wz * planetSettings.hillFrequency,
    5,
    0.5,
    2.05,
    noise3D,
  ) * planetSettings.hillAmplitude * landSurfaceMask;

  // 능선 노이즈와 저주파 판 경계를 곱해 길고 날카로운 산맥 형성
  const ridgeNoise = fbm(
    wx * planetSettings.ridgeFrequency + 71.3,
    wy * planetSettings.ridgeFrequency - 24.6,
    wz * planetSettings.ridgeFrequency + 10.8,
    3,
    0.52,
    2.08,
    noise3D,
  );
  const ridge = Math.pow(Math.max(0, 1 - Math.abs(ridgeNoise)), 4);
  const ruggedField = fbm(
    wx * 1.8 - 19.1,
    wy * 1.8 + 33.4,
    wz * 1.8 + 58.2,
    4,
    0.52,
    2.03,
    noise3D,
  );
  const ruggedness = smoothstep(
    planetSettings.ruggedRegionThreshold,
    planetSettings.ruggedRegionThreshold + planetSettings.ruggedRegionFade,
    ruggedField,
  ) * smoothstep(0.82, 1, landMask);
  const ridges = ridge
    * ruggedness
    * planetSettings.ridgeAmplitude
    * smoothstep(0.35, 0.78, landMask)
    * landSurfaceMask;

  // 좁은 음의 능선으로 계곡과 배수로에 가까운 절삭 형태 추가
  const erosionField = Math.max(0, 1 - Math.abs(noise3D(
    wx * 13.5 + 6.2,
    wy * 13.5 - 44.3,
    wz * 13.5 + 29.7,
  )) * 4.2);
  const erosion = erosionField * erosionField * erosionField
    * planetSettings.erosionStrength
    * ruggedness;
  const surfaceDetail = fbm(
    wx * planetSettings.detailFrequency,
    wy * planetSettings.detailFrequency,
    wz * planetSettings.detailFrequency,
    3,
    0.45,
    2.15,
    noise3D,
  ) * planetSettings.detailAmplitude * (0.2 + ruggedness * 0.8) * landSurfaceMask;

  const elevation = baseElevation
    + hills
    + ruggedness * ruggedness * planetSettings.ruggedUplift
    + ridges
    - erosion
    + surfaceDetail;

  const isIsland = islandUplift > 0 && elevation >= planetSettings.seaLevel;
  if (metadata) metadata.isIsland = isIsland;

  const icePatch = sampleIcePatch(ux, uy, uz, noise3D);
  const icePlateElevation = planetSettings.seaLevel + planetSettings.icePlateSurfaceOffset;
  const iceMask = !isIsland
    && elevation >= planetSettings.seaLevel
    && elevation <= icePlateElevation
    ? smoothstep(
        planetSettings.icePatchThreshold - planetSettings.icePatchEdgeFade,
        planetSettings.icePatchThreshold,
        icePatch,
      )
    : 0;
  return lerp(
    elevation,
    icePlateElevation,
    iceMask,
  );
}

export function fbm(
  x: number,
  y: number,
  z: number,
  octaves: number,
  persistence: number,
  lacunarity: number,
  noise3D: TerrainNoise3D,
): number {
  let total = 0;
  let frequency = 1;
  let amplitude = 1;
  let maxValue = 0;
  for (let octave = 0; octave < octaves; octave++) {
    total += noise3D(x * frequency, y * frequency, z * frequency) * amplitude;
    maxValue += amplitude;
    amplitude *= persistence;
    frequency *= lacunarity;
  }
  return total / maxValue;
}

function sampleIslandUplift(
  ux: number,
  uy: number,
  uz: number,
  oceanMask: number,
  lakeMask: number,
  activeLake: LakeBasin | undefined,
  waterDepth: number,
  noise3D: TerrainNoise3D,
): number {
  let uplift = 0;
  if (oceanMask > 0.2) {
    for (const island of OCEAN_ISLANDS) {
      const profile = sampleIslandProfile(ux, uy, uz, island, noise3D)
        * smoothstep(0.5, 0.9, oceanMask);
      uplift = Math.max(
        uplift,
        profile * (waterDepth + island.height * (0.3 + profile * 0.7)),
      );
    }
  }

  if (lakeMask > 0.2 && activeLake?.island) {
    const profile = sampleIslandProfile(ux, uy, uz, activeLake.island, noise3D)
      * smoothstep(0.5, 0.9, lakeMask);
    uplift = Math.max(
      uplift,
      profile * (waterDepth + activeLake.island.height * (0.3 + profile * 0.7)),
    );
  }
  return uplift;
}

function sampleIslandProfile(
  ux: number,
  uy: number,
  uz: number,
  island: IslandShape,
  noise3D: TerrainNoise3D,
): number {
  const dot = Math.max(-1, Math.min(
    1,
    ux * island.center[0] + uy * island.center[1] + uz * island.center[2],
  ));
  const angularDistance = Math.acos(dot);
  if (angularDistance > island.radius * 1.35) return 0;

  const shapeNoise = fbm(
    ux * planetSettings.islandShapeFrequency + island.noiseOffset,
    uy * planetSettings.islandShapeFrequency - island.noiseOffset * 0.37,
    uz * planetSettings.islandShapeFrequency + island.noiseOffset * 0.61,
    3,
    0.52,
    2,
    noise3D,
  );
  const warpedDistance = angularDistance * (
    1 + shapeNoise * planetSettings.islandShapeVariation
  );
  const radialHeight = Math.max(0, 1 - warpedDistance / island.radius);
  return radialHeight * radialHeight * (3 - 2 * radialHeight);
}

function sampleBasinMask(
  ux: number,
  uy: number,
  uz: number,
  center: readonly number[],
  radius: number,
  shoreWidth: number,
  boundaryNoise: number,
): number {
  const dot = Math.max(-1, Math.min(1, ux * center[0] + uy * center[1] + uz * center[2]));
  const noisyRadius = Math.max(shoreWidth, radius - boundaryNoise);
  return smoothstep(
    Math.cos(noisyRadius + shoreWidth),
    Math.cos(Math.max(0, noisyRadius - shoreWidth)),
    dot,
  );
}

function sampleLakeBasinMask(
  ux: number,
  uy: number,
  uz: number,
  lake: LakeBasin,
  noise3D: TerrainNoise3D,
): number {
  const centerDot = ux * lake.center[0] + uy * lake.center[1] + uz * lake.center[2];
  if (centerDot < Math.cos(lake.radius * 1.35 + planetSettings.lakeShoreWidth)) return 0;

  let mask = 0;
  for (const lobe of lake.lobes) {
    const lobeRadius = Math.max(lobe.radiusX, lobe.radiusY);
    const shoreWidth = Math.min(
      planetSettings.lakeShoreWidth,
      Math.max(0.03, Math.min(lobe.radiusX, lobe.radiusY) * 0.65),
    );
    const lobeDot = ux * lobe.center[0] + uy * lobe.center[1] + uz * lobe.center[2];
    const influenceRadius = lobeRadius * (1 + planetSettings.lakeBoundaryVariation)
      + shoreWidth;
    if (lobeDot < Math.cos(influenceRadius)) continue;
    const tangentProjection = ux * lobe.tangent[0]
      + uy * lobe.tangent[1]
      + uz * lobe.tangent[2];
    const bitangentProjection = ux * lobe.bitangent[0]
      + uy * lobe.bitangent[1]
      + uz * lobe.bitangent[2];
    const angle = Math.atan2(bitangentProjection, tangentProjection);
    const cosAngle = Math.cos(angle);
    const sinAngle = Math.sin(angle);
    const ellipticalRadius = 1 / Math.sqrt(
      cosAngle * cosAngle / (lobe.radiusX * lobe.radiusX)
      + sinAngle * sinAngle / (lobe.radiusY * lobe.radiusY),
    );
    const boundaryNoise = sampleLakeBoundaryNoise(ux, uy, uz, lobe, noise3D);
    mask = Math.max(mask, sampleBasinMask(
      ux,
      uy,
      uz,
      lobe.center,
      ellipticalRadius,
      shoreWidth,
      boundaryNoise,
    ));
  }
  return mask;
}

function sampleLakeBoundaryNoise(
  ux: number,
  uy: number,
  uz: number,
  lobe: BasinLobe,
  noise3D: TerrainNoise3D,
): number {
  const offset = lobe.noiseOffset;
  const broad = fbm(
    ux * planetSettings.lakeBoundaryWarpFrequency + offset,
    uy * planetSettings.lakeBoundaryWarpFrequency - offset * 0.41,
    uz * planetSettings.lakeBoundaryWarpFrequency + offset * 0.73,
    3,
    0.52,
    2,
    noise3D,
  );
  const detail = fbm(
    ux * planetSettings.lakeBoundaryDetailFrequency - offset * 0.63,
    uy * planetSettings.lakeBoundaryDetailFrequency + offset * 0.87,
    uz * planetSettings.lakeBoundaryDetailFrequency + offset * 0.29,
    3,
    0.48,
    2.05,
    noise3D,
  );
  return (broad * 0.72 + detail * 0.28)
    * Math.min(lobe.radiusX, lobe.radiusY)
    * planetSettings.lakeBoundaryVariation;
}

function createLakeBasins(): readonly LakeBasin[] {
  const random = alea('snowy-planet-lakes-v2');
  const basins: LakeBasin[] = [];
  let attempts = 0;

  while (basins.length < planetSettings.lakeCount && attempts < 500) {
    attempts++;
    const y = random() * 1.7 - 0.85;
    const longitude = random() * Math.PI * 2;
    const radial = Math.sqrt(1 - y * y);
    const center = normalizeDirection(
      Math.cos(longitude) * radial,
      y,
      Math.sin(longitude) * radial,
    );
    const radius = lerp(
      planetSettings.lakeMinAngularRadius,
      planetSettings.lakeMaxAngularRadius,
      random(),
    );
    if (dotDirections(center, OCEAN_CENTER) > Math.cos(
      radius + planetSettings.oceanAngularRadius + 0.09,
    )) continue;
    if (basins.some((basin) => dotDirections(center, basin.center) > Math.cos(
      radius + basin.radius + 0.055,
    ))) continue;

    const island = random() < planetSettings.lakeIslandProbability
      ? createLakeIsland(center, radius, random)
      : undefined;
    const boundaryOffset = fract(Math.sin(
      center[0] * 127.1 + center[1] * 311.7 + center[2] * 74.7 + radius * 193.3,
    ) * 43758.5453) * 300 + 20;
    basins.push({
      center,
      radius,
      boundaryOffset,
      lobes: createLakeLobes(center, radius, boundaryOffset),
      island,
    });
  }
  return basins;
}

function createLakeLobes(
  center: Direction,
  radius: number,
  boundaryOffset: number,
): readonly BasinLobe[] {
  const random = alea(`snowy-lake-shape-${boundaryOffset}`);
  const reference: Direction = Math.abs(center[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const tangent = normalizeDirection(
    reference[1] * center[2] - reference[2] * center[1],
    reference[2] * center[0] - reference[0] * center[2],
    reference[0] * center[1] - reference[1] * center[0],
  );
  const bitangent = normalizeDirection(
    center[1] * tangent[2] - center[2] * tangent[1],
    center[2] * tangent[0] - center[0] * tangent[2],
    center[0] * tangent[1] - center[1] * tangent[0],
  );
  const baseAngle = random() * Math.PI * 2;
  const orientedTangent = normalizeDirection(
    tangent[0] * Math.cos(baseAngle) + bitangent[0] * Math.sin(baseAngle),
    tangent[1] * Math.cos(baseAngle) + bitangent[1] * Math.sin(baseAngle),
    tangent[2] * Math.cos(baseAngle) + bitangent[2] * Math.sin(baseAngle),
  );
  const orientedBitangent = normalizeDirection(
    center[1] * orientedTangent[2] - center[2] * orientedTangent[1],
    center[2] * orientedTangent[0] - center[0] * orientedTangent[2],
    center[0] * orientedTangent[1] - center[1] * orientedTangent[0],
  );
  const lobes: BasinLobe[] = [{
    center,
    radiusX: radius * lerp(0.82, 1, random()),
    radiusY: radius * lerp(0.48, 0.76, random()),
    tangent: orientedTangent,
    bitangent: orientedBitangent,
    noiseOffset: boundaryOffset,
  }];
  const secondaryCount = 1 + Math.floor(random() * 2);
  const lobeDirection = baseAngle + (random() - 0.5) * 0.8;

  for (let index = 0; index < secondaryCount; index++) {
    const angle = lobeDirection + (random() - 0.5) * 1.2;
    const offset = radius * lerp(0.3, 0.55, random());
    const localX = tangent[0] * Math.cos(angle) + bitangent[0] * Math.sin(angle);
    const localY = tangent[1] * Math.cos(angle) + bitangent[1] * Math.sin(angle);
    const localZ = tangent[2] * Math.cos(angle) + bitangent[2] * Math.sin(angle);
    const lobeCenter = normalizeDirection(
        center[0] * Math.cos(offset) + localX * Math.sin(offset),
        center[1] * Math.cos(offset) + localY * Math.sin(offset),
        center[2] * Math.cos(offset) + localZ * Math.sin(offset),
      );
    const lobeTangent = normalizeDirection(
      orientedTangent[0] - lobeCenter[0] * dotDirections(orientedTangent, lobeCenter),
      orientedTangent[1] - lobeCenter[1] * dotDirections(orientedTangent, lobeCenter),
      orientedTangent[2] - lobeCenter[2] * dotDirections(orientedTangent, lobeCenter),
    );
    const lobeBitangent = normalizeDirection(
      lobeCenter[1] * lobeTangent[2] - lobeCenter[2] * lobeTangent[1],
      lobeCenter[2] * lobeTangent[0] - lobeCenter[0] * lobeTangent[2],
      lobeCenter[0] * lobeTangent[1] - lobeCenter[1] * lobeTangent[0],
    );
    lobes.push({
      center: lobeCenter,
      radiusX: radius * lerp(0.36, 0.58, random()),
      radiusY: radius * lerp(0.25, 0.46, random()),
      tangent: lobeTangent,
      bitangent: lobeBitangent,
      noiseOffset: boundaryOffset + (index + 1) * 47.3,
    });
  }
  return lobes;
}

function createLakeIsland(
  center: Direction,
  lakeRadius: number,
  random: ReturnType<typeof alea>,
): IslandShape {
  const reference: Direction = Math.abs(center[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const tangent = normalizeDirection(
    reference[1] * center[2] - reference[2] * center[1],
    reference[2] * center[0] - reference[0] * center[2],
    reference[0] * center[1] - reference[1] * center[0],
  );
  const bitangent = normalizeDirection(
    center[1] * tangent[2] - center[2] * tangent[1],
    center[2] * tangent[0] - center[0] * tangent[2],
    center[0] * tangent[1] - center[1] * tangent[0],
  );
  const angle = random() * Math.PI * 2;
  const offset = lakeRadius * lerp(0.08, 0.22, random());
  const radius = Math.max(0.04, lakeRadius * lerp(0.34, 0.44, random()));
  return {
    center: normalizeDirection(
      center[0] * Math.cos(offset)
        + (tangent[0] * Math.cos(angle) + bitangent[0] * Math.sin(angle)) * Math.sin(offset),
      center[1] * Math.cos(offset)
        + (tangent[1] * Math.cos(angle) + bitangent[1] * Math.sin(angle)) * Math.sin(offset),
      center[2] * Math.cos(offset)
        + (tangent[2] * Math.cos(angle) + bitangent[2] * Math.sin(angle)) * Math.sin(offset),
    ),
    radius,
    height: planetSettings.lakeIslandHeight * lerp(0.8, 1.2, random()),
    noiseOffset: random() * 200 + 20,
  };
}

function normalizeDirection(x: number, y: number, z: number): Direction {
  const inverseLength = 1 / Math.hypot(x, y, z);
  return [x * inverseLength, y * inverseLength, z * inverseLength];
}

function dotDirections(a: Direction, b: Direction): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function smoothstep(min: number, max: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function fract(value: number): number {
  return value - Math.floor(value);
}

export type Noise3D = (x: number, y: number, z: number) => number;

export function sampleIcePatch(
  x: number,
  y: number,
  z: number,
  noise3D: Noise3D,
): number {
  const warp = noise3D(
    x * 1.15 + 19.7,
    y * 1.15 - 8.3,
    z * 1.15 + 27.1,
  );
  const broad = noise3D(
    x * 2.5 + warp * 0.9,
    y * 2.5 - warp * 0.6,
    z * 2.5 + warp * 0.75,
  );
  const edge = noise3D(
    x * 7.5 - 31.4,
    y * 7.5 + 12.8,
    z * 7.5 + 44.6,
  );

  return Math.max(-1, Math.min(1, broad + edge * 0.18));
}

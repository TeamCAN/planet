import { useEffect, useMemo, useRef } from 'react';
import { createPortal, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CELESTIAL_DISTANCE, celestialVisualScene } from './celestialScene';
import { getTimeLightState } from './timeRuntime';

const SUN_SIZE = 190;
const MOON_SIZE = 142;
const STAR_COUNT = 960;
const STAR_EMISSION = new THREE.Color().setRGB(1.82, 1.88, 2.08);
const STAR_PALETTE = [0.65, 0.79, 0.93].flatMap((brightness) => (
  [0.25, 0.75].map((temperature) => new THREE.Color().setRGB(
    STAR_EMISSION.r * brightness * THREE.MathUtils.lerp(0.78, 1, temperature),
    STAR_EMISSION.g * brightness * THREE.MathUtils.lerp(0.86, 0.98, temperature),
    STAR_EMISSION.b * brightness,
  ))
));
const SUN_CORE_EMISSION = new THREE.Color().setRGB(2.8, 2.15, 1.1);
const SUN_GLOW_EMISSION = new THREE.Color().setRGB(2.2, 1.2, 0.38);
const MOON_CORE_EMISSION = new THREE.Color().setRGB(1.28, 1.38, 1.72);
const MOON_GLOW_EMISSION = new THREE.Color().setRGB(0.82, 0.94, 1.5);
const _sourceDirection = new THREE.Vector3();

function createCanvasTexture(
  draw: (context: CanvasRenderingContext2D, size: number) => void,
  size = 512,
) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('천체 텍스처 캔버스 생성 실패');
  draw(context, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

function seededRandom(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 0xffffffff;
  };
}

function createSunCoreTexture() {
  return createCanvasTexture((context, size) => {
    const center = size / 2;
    const radius = size * 0.43;
    const core = context.createRadialGradient(
      center - radius * 0.2,
      center - radius * 0.2,
      radius * 0.04,
      center,
      center,
      radius,
    );
    core.addColorStop(0, '#fffdf0');
    core.addColorStop(0.46, '#fff2a3');
    core.addColorStop(0.82, '#ffb642');
    core.addColorStop(0.96, '#ff7a28');
    core.addColorStop(1, 'rgba(255, 102, 24, 0)');
    context.fillStyle = core;
    context.fillRect(0, 0, size, size);

    const random = seededRandom(271828);
    context.globalCompositeOperation = 'screen';
    for (let index = 0; index < 90; index += 1) {
      const angle = random() * Math.PI * 2;
      const distance = Math.sqrt(random()) * radius * 0.72;
      const spotRadius = size * (0.006 + random() * 0.02);
      context.beginPath();
      context.arc(
        center + Math.cos(angle) * distance,
        center + Math.sin(angle) * distance,
        spotRadius,
        0,
        Math.PI * 2,
      );
      context.fillStyle = `rgba(255, 250, 195, ${0.05 + random() * 0.11})`;
      context.fill();
    }
  });
}

function createSunGlowTexture() {
  return createCanvasTexture((context, size) => {
    const center = size / 2;
    const glow = context.createRadialGradient(center, center, 0, center, center, center);
    glow.addColorStop(0, 'rgba(255, 242, 165, 0.92)');
    glow.addColorStop(0.24, 'rgba(255, 190, 72, 0.5)');
    glow.addColorStop(0.58, 'rgba(255, 126, 42, 0.13)');
    glow.addColorStop(1, 'rgba(255, 94, 24, 0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, size, size);
  }, 256);
}

function createMoonTexture() {
  return createCanvasTexture((context, size) => {
    const center = size / 2;
    const radius = size * 0.43;
    const surface = context.createRadialGradient(
      center - radius * 0.36,
      center - radius * 0.4,
      radius * 0.05,
      center,
      center,
      radius,
    );
    surface.addColorStop(0, '#f9fbff');
    surface.addColorStop(0.54, '#d9e0ef');
    surface.addColorStop(0.88, '#aab6d2');
    surface.addColorStop(1, 'rgba(112, 126, 164, 0)');
    context.fillStyle = surface;
    context.fillRect(0, 0, size, size);

    context.save();
    context.beginPath();
    context.arc(center, center, radius * 0.96, 0, Math.PI * 2);
    context.clip();
    const random = seededRandom(161803);
    for (let index = 0; index < 34; index += 1) {
      const angle = random() * Math.PI * 2;
      const distance = Math.sqrt(random()) * radius * 0.74;
      const craterRadius = radius * (0.022 + random() * 0.095);
      const x = center + Math.cos(angle) * distance;
      const y = center + Math.sin(angle) * distance;
      const crater = context.createRadialGradient(
        x - craterRadius * 0.26,
        y - craterRadius * 0.26,
        craterRadius * 0.1,
        x,
        y,
        craterRadius,
      );
      crater.addColorStop(0, 'rgba(239, 244, 255, 0.52)');
      crater.addColorStop(0.55, 'rgba(122, 137, 174, 0.3)');
      crater.addColorStop(0.82, 'rgba(88, 104, 145, 0.38)');
      crater.addColorStop(1, 'rgba(202, 211, 232, 0)');
      context.fillStyle = crater;
      context.beginPath();
      context.arc(x, y, craterRadius, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  });
}

function createMoonGlowTexture() {
  return createCanvasTexture((context, size) => {
    const center = size / 2;
    const glow = context.createRadialGradient(center, center, 0, center, center, center);
    glow.addColorStop(0, 'rgba(211, 222, 255, 0.58)');
    glow.addColorStop(0.38, 'rgba(164, 184, 255, 0.2)');
    glow.addColorStop(1, 'rgba(126, 151, 255, 0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, size, size);
  }, 256);
}

function createStarGeometry(layer: number) {
  const random = seededRandom(314159 + layer * 2718);
  const positions: number[] = [];
  const colors: number[] = [];
  const layerCount = Math.floor(STAR_COUNT * [0.58, 0.29, 0.13][layer]);

  for (let index = 0; index < layerCount; index += 1) {
    const y = random() * 2 - 1;
    const angle = random() * Math.PI * 2;
    const horizontalRadius = Math.sqrt(1 - y * y);
    positions.push(
      Math.cos(angle) * horizontalRadius * CELESTIAL_DISTANCE,
      y * CELESTIAL_DISTANCE,
      Math.sin(angle) * horizontalRadius * CELESTIAL_DISTANCE,
    );

    const temperature = random();
    const brightness = 0.58 + random() * 0.42;
    colors.push(
      brightness * THREE.MathUtils.lerp(0.78, 1, temperature),
      brightness * THREE.MathUtils.lerp(0.86, 0.98, temperature),
      brightness,
    );
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

function StarLayer({
  source,
  layer,
  setMaterialRef,
}: {
  source: THREE.BufferGeometry;
  layer: number;
  setMaterialRef: (bucket: number, material: THREE.MeshBasicMaterial | null) => void;
}) {
  const geometries = useMemo(() => {
    const sourcePositions = source.getAttribute('position');
    const sourceColors = source.getAttribute('color');
    const markerSource = new THREE.OctahedronGeometry([3.2, 5, 7.5][layer], 0);
    const marker = markerSource.index ? markerSource.toNonIndexed() : markerSource;
    const markerPositions = marker.getAttribute('position');
    const markerNormals = marker.getAttribute('normal');
    const markerUvs = marker.getAttribute('uv');
    const buckets = STAR_PALETTE.map(() => ({
      positions: [] as number[],
      normals: [] as number[],
      uvs: [] as number[],
    }));

    for (let star = 0; star < sourcePositions.count; star++) {
      const brightnessBucket = sourceColors.getZ(star) < 0.72 ? 0 : sourceColors.getZ(star) < 0.86 ? 1 : 2;
      const temperatureBucket = sourceColors.getX(star) / sourceColors.getZ(star) < 0.89 ? 0 : 1;
      const bucket = buckets[brightnessBucket * 2 + temperatureBucket];
      for (let vertex = 0; vertex < markerPositions.count; vertex++) {
        bucket.positions.push(
          sourcePositions.getX(star) + markerPositions.getX(vertex),
          sourcePositions.getY(star) + markerPositions.getY(vertex),
          sourcePositions.getZ(star) + markerPositions.getZ(vertex),
        );
        bucket.normals.push(markerNormals.getX(vertex), markerNormals.getY(vertex), markerNormals.getZ(vertex));
        bucket.uvs.push(markerUvs.getX(vertex), markerUvs.getY(vertex));
      }
    }

    marker.dispose();
    if (marker !== markerSource) markerSource.dispose();
    return buckets.map((bucket) => {
      const result = new THREE.BufferGeometry();
      result.setAttribute('position', new THREE.Float32BufferAttribute(bucket.positions, 3));
      result.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.normals, 3));
      result.setAttribute('uv', new THREE.Float32BufferAttribute(bucket.uvs, 2));
      return result;
    });
  }, [layer, source]);

  useEffect(() => () => geometries.forEach((geometry) => geometry.dispose()), [geometries]);

  return (
    <group>
      {geometries.map((geometry, bucket) => (
        <mesh key={bucket} geometry={geometry} renderOrder={-30 + layer} frustumCulled={false}>
          <meshBasicMaterial
            ref={(material) => setMaterialRef(bucket, material)}
            color={STAR_PALETTE[bucket]}
            transparent
            opacity={0}
            depthTest={false}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}

export function CelestialVisuals({ active = true }: { active?: boolean }) {
  const sunRef = useRef<THREE.Group>(null);
  const moonRef = useRef<THREE.Group>(null);
  const starsRef = useRef<THREE.Group>(null);
  const sunCoreMaterialRef = useRef<THREE.SpriteMaterial>(null);
  const sunGlowMaterialRef = useRef<THREE.SpriteMaterial>(null);
  const moonCoreMaterialRef = useRef<THREE.SpriteMaterial>(null);
  const moonGlowMaterialRef = useRef<THREE.SpriteMaterial>(null);
  const starMaterialRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const textures = useMemo(() => ({
    sunCore: createSunCoreTexture(),
    sunGlow: createSunGlowTexture(),
    moonCore: createMoonTexture(),
    moonGlow: createMoonGlowTexture(),
  }), []);
  const starGeometries = useMemo(
    () => [0, 1, 2].map((layer) => createStarGeometry(layer)),
    [],
  );

  useEffect(() => () => {
    textures.sunCore.dispose();
    textures.sunGlow.dispose();
    textures.moonCore.dispose();
    textures.moonGlow.dispose();
    starGeometries.forEach((geometry) => geometry.dispose());
  }, [starGeometries, textures]);

  useFrame(({ camera, clock }) => {
    const light = getTimeLightState();
    const sun = sunRef.current;
    const moon = moonRef.current;
    const stars = starsRef.current;
    const sunVisibility = light.sunVisibility;
    const moonVisibility = light.moonVisibility;
    const starVisibility = light.starVisibility;

    if (sun) {
      _sourceDirection.copy(light.sunPosition).sub(light.target).normalize();
      sun.position.copy(camera.position).addScaledVector(_sourceDirection, CELESTIAL_DISTANCE);
      sun.visible = sunVisibility > 0.001;
    }
    if (moon) {
      _sourceDirection.copy(light.moonPosition).sub(light.target).normalize();
      moon.position.copy(camera.position).addScaledVector(_sourceDirection, CELESTIAL_DISTANCE);
      moon.visible = moonVisibility > 0.001;
    }
    if (stars) {
      stars.position.copy(camera.position);
      stars.visible = starVisibility > 0.001;
    }

    if (sunCoreMaterialRef.current) sunCoreMaterialRef.current.opacity = sunVisibility;
    if (sunGlowMaterialRef.current) sunGlowMaterialRef.current.opacity = sunVisibility * 0.76;
    if (moonCoreMaterialRef.current) moonCoreMaterialRef.current.opacity = moonVisibility;
    if (moonGlowMaterialRef.current) moonGlowMaterialRef.current.opacity = moonVisibility * 0.52;
    const twinkleTime = clock.elapsedTime;
    for (let index = 0; index < starMaterialRefs.current.length; index += 1) {
      const material = starMaterialRefs.current[index];
      if (!material) continue;
      const layer = Math.floor(index / STAR_PALETTE.length);
      const twinkle = 0.82 + Math.sin(twinkleTime * (0.7 + layer * 0.31) + layer * 2.1) * 0.18;
      material.opacity = starVisibility * twinkle * (0.74 + layer * 0.12);
    }
  });

  return createPortal(
    <group name="gameplay-celestials" visible={active}>
      <group ref={starsRef} rotation={[0.18, -0.42, 0.08]}>
        {starGeometries.map((geometry, layer) => (
          <StarLayer
            key={layer}
            source={geometry}
            layer={layer}
            setMaterialRef={(bucket, material) => {
              starMaterialRefs.current[layer * STAR_PALETTE.length + bucket] = material;
            }}
          />
        ))}
      </group>
      <group ref={sunRef}>
        <sprite scale={[SUN_SIZE * 2.9, SUN_SIZE * 2.9, 1]} renderOrder={-20}>
          <spriteMaterial
            ref={sunGlowMaterialRef}
            map={textures.sunGlow}
            color={SUN_GLOW_EMISSION}
            transparent
            depthTest={false}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </sprite>
        <sprite scale={[SUN_SIZE, SUN_SIZE, 1]} renderOrder={-19}>
          <spriteMaterial
            ref={sunCoreMaterialRef}
            map={textures.sunCore}
            color={SUN_CORE_EMISSION}
            transparent
            depthTest={false}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
      </group>
      <group ref={moonRef}>
        <sprite scale={[MOON_SIZE * 2.25, MOON_SIZE * 2.25, 1]} renderOrder={-20}>
          <spriteMaterial
            ref={moonGlowMaterialRef}
            map={textures.moonGlow}
            color={MOON_GLOW_EMISSION}
            transparent
            depthTest={false}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </sprite>
        <sprite scale={[MOON_SIZE, MOON_SIZE, 1]} renderOrder={-19}>
          <spriteMaterial
            ref={moonCoreMaterialRef}
            map={textures.moonCore}
            color={MOON_CORE_EMISSION}
            transparent
            depthTest={false}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
      </group>
    </group>,
    celestialVisualScene,
  );
}

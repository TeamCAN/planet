import { memo, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
import { updateUniformsPartial } from 'core-vfx';
import {
  Appearance,
  Blending,
  EmitterShape,
  Lighting,
  Side,
  VFXParticles,
  useVFXStore,
} from 'r3f-vfx';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { useSnowballStore } from '@/features/snowball/stores/useSnowballStore';
import GroundWeatherRegions from './GroundWeatherRegions';
import { getGroundWeatherAt, GROUND_WEATHER_REGIONS } from './groundWeatherConfig';
import { WeatherType } from './types';
import { useGroundWeatherStore } from './useGroundWeatherStore';

const worldUp = new THREE.Vector3(0, 1, 0);
const localUp = new THREE.Vector3(0, 1, 0);
const cameraWorldPosition = new THREE.Vector3();
const observerWorldPosition = new THREE.Vector3();
const normalizedObserverDirection = new THREE.Vector3();
const previousObserverWorldPosition = new THREE.Vector3();
const observerTravelDirection = new THREE.Vector3();
const cameraForward = new THREE.Vector3();
const emitterWorldPosition = new THREE.Vector3();
const emissionDirection = new THREE.Vector3();
const stormWindDirection = new THREE.Vector3();
const groundPowderDirection = new THREE.Vector3();
const groundPowderPosition = new THREE.Vector3();
const emitterQuaternion = new THREE.Quaternion();
const SNOW_EMITTER_HEIGHT = 14;
const SNOW_EMITTER_FORWARD_OFFSET = 13;
const WARMUP_DIRECTION = [[0, 0], [-1, -1], [0, 0]] as [
  [number, number],
  [number, number],
  [number, number],
];

function createLowPolyFlakeGeometry(radius: number) {
  const geometry = new THREE.IcosahedronGeometry(radius, 1);
  geometry.scale(1, 0.82, 1);
  geometry.computeVertexNormals();
  return geometry;
}

function createBlizzardFlakeGeometry(radius: number) {
  const geometry = new THREE.IcosahedronGeometry(radius, 1);
  // Keep a subtle directional silhouette without turning flakes into ellipses.
  geometry.scale(1.15, 0.92, 1);
  geometry.computeVertexNormals();
  return geometry;
}

interface SnowParticleSystemsProps {
  shardGeometry: THREE.BufferGeometry;
  blizzardGeometry: THREE.BufferGeometry;
}

// Weather state changes must not re-render the particle systems. r3f-vfx updates
// uniforms for every new array prop, which can stall the WebGPU queue at a boundary.
const SnowParticleSystems = memo(function SnowParticleSystems({
  shardGeometry,
  blizzardGeometry,
}: SnowParticleSystemsProps) {
  return (
    <>
      <VFXParticles
        name="ground-weather-snow"
        geometry={shardGeometry}
        maxParticles={280}
        autoStart={false}
        startPosition={[[0, 0], [0, 0], [0, 0]]}
        emitterShape={EmitterShape.SPHERE}
        emitterRadius={[10, 28]}
        emitterDirection={[0, 1, 0]}
        speed={[5, 6.2]}
        gravity={[0, 0, 0]}
        lifetime={[9, 12]}
        size={[0.85, 2]}
        colorStart={['#f8fdff', '#eefaff']}
        colorEnd={['#e8f7fc', '#ffffff']}
        fadeSize={[1, 0.72]}
        fadeOpacity={[0.68, 0]}
        rotation={[[0, Math.PI * 2], [0, Math.PI * 2], [0, Math.PI * 2]]}
        rotationSpeed={[[-0.55, 0.55], [-0.8, 0.8], [-0.55, 0.55]]}
        appearance={Appearance.DEFAULT}
        lighting={Lighting.BASIC}
        blending={Blending.NORMAL}
        side={Side.DOUBLE}
        depthTest
      />
      <VFXParticles
        name="ground-weather-heavy-snow"
        geometry={shardGeometry}
        maxParticles={480}
        autoStart={false}
        startPosition={[[0, 0], [0, 0], [0, 0]]}
        emitterShape={EmitterShape.SPHERE}
        emitterRadius={[10, 28]}
        emitterDirection={[0, 1, 0]}
        speed={[32, 42]}
        gravity={[0, 0, 0]}
        lifetime={[5, 7]}
        size={[0.95, 2.35]}
        colorStart={['#f4fbff', '#e4f5fc']}
        colorEnd={['#d9eff8', '#ffffff']}
        fadeSize={[1, 0.65]}
        fadeOpacity={[0.82, 0]}
        rotation={[[0, Math.PI * 2], [0, Math.PI * 2], [0, Math.PI * 2]]}
        rotationSpeed={[[-0.8, 0.8], [-1.1, 1.1], [-0.8, 0.8]]}
        appearance={Appearance.DEFAULT}
        lighting={Lighting.BASIC}
        blending={Blending.NORMAL}
        side={Side.DOUBLE}
        depthTest
      />
      <VFXParticles
        name="ground-weather-blizzard"
        geometry={blizzardGeometry}
        maxParticles={900}
        autoStart={false}
        startPosition={[[0, 0], [0, 0], [0, 0]]}
        emitterShape={EmitterShape.SPHERE}
        emitterRadius={[10, 28]}
        emitterDirection={[0, 1, 0]}
        speed={[70, 90]}
        gravity={[0, 0, 0]}
        lifetime={[2.2, 3.2]}
        size={[0.6, 2.8]}
        colorStart={['#ffffff', '#dff3fb']}
        colorEnd={['#cde8f3', '#ffffff']}
        fadeSize={[1, 0.5]}
        fadeOpacity={[0.95, 0]}
        rotation={[[0, Math.PI * 2], [0, Math.PI * 2], [0, Math.PI * 2]]}
        rotationSpeed={[[-0.7, 0.7], [-1.05, 1.05], [-0.7, 0.7]]}
        appearance={Appearance.DEFAULT}
        lighting={Lighting.BASIC}
        blending={Blending.NORMAL}
        side={Side.DOUBLE}
        depthTest
      />
      <VFXParticles
        name="ground-weather-blizzard-powder"
        geometry={shardGeometry}
        maxParticles={240}
        autoStart={false}
        startPosition={[[0, 0], [0, 0], [0, 0]]}
        emitterShape={EmitterShape.DISK}
        emitterRadius={[3, 28]}
        emitterDirection={[0, 1, 0]}
        speed={[20, 32]}
        gravity={[0, 0, 0]}
        lifetime={[1, 2]}
        size={[0.18, 0.65]}
        colorStart={['#ffffff', '#e5f5fb']}
        colorEnd={['#d7edf6', '#ffffff']}
        fadeSize={[0.75, 0.18]}
        fadeOpacity={[0.72, 0]}
        rotation={[[0, Math.PI * 2], [0, Math.PI * 2], [0, Math.PI * 2]]}
        rotationSpeed={[[-1, 1], [-1.4, 1.4], [-1, 1]]}
        appearance={Appearance.DEFAULT}
        lighting={Lighting.BASIC}
        blending={Blending.NORMAL}
        side={Side.DOUBLE}
        depthTest
      />
    </>
  );
});

export default function LowPolyWeather() {
  const localWeather = useGroundWeatherStore((state) => state.weather);
  const localIntensity = useGroundWeatherStore((state) => state.intensity);
  const manualWeather = useGroundWeatherStore((state) => state.manualWeather);
  const groundWeather = useGroundWeatherStore((state) => state.groundWeather);
  const showWeatherAreas = useGroundWeatherStore((state) => state.showWeatherAreas);
  const testRegions = useGroundWeatherStore((state) => state.testRegions);
  const effectiveWeather = groundWeather ? localWeather : manualWeather;
  const weatherIntensity = groundWeather ? Math.max(1, localIntensity) : 1;
  const elapsedRef = useRef(0);
  const nextWeatherCheckRef = useRef(0);
  const emissionAccumulatorRef = useRef(0);
  const emittedWeatherKeyRef = useRef('clear');
  const weatherBlendRef = useRef(0);
  const hasPreviousObserverPositionRef = useRef(false);
  const travelDirectionRef = useRef(new THREE.Vector3());
  const vfxWarmedUpRef = useRef(false);
  const world = useWorld();
  const camera = useThree((state) => state.camera);
  const shardGeometry = useMemo(() => createLowPolyFlakeGeometry(0.115), []);
  const blizzardGeometry = useMemo(() => createBlizzardFlakeGeometry(0.115), []);

  const blizzard = effectiveWeather === WeatherType.Blizzard;
  const heavySnow = effectiveWeather === WeatherType.HeavySnow;
  const snowing = effectiveWeather !== WeatherType.Clear;
  const emissionBatchInterval = 0.12;
  // Keep the steady-state live count below the circular pool capacity. Overlap
  // strengthens weather without allowing intensity=2 to double a saturated pool.
  const overlapRateMultiplier = 1 + (weatherIntensity - 1) * 0.35;
  const shardEmissionRate = (blizzard ? 220 : heavySnow ? 100 : 40)
    * overlapRateMultiplier;
  const shardBatchCount = Math.max(
    1,
    Math.round(shardEmissionRate * emissionBatchInterval),
  );
  const windSpeed = (blizzard ? 75 : heavySnow ? 11 : 0.7)
    * (1 + (weatherIntensity - 1) * 0.35);
  const fallSpeed = (blizzard ? 23 : heavySnow ? 13 : 5.5)
    * (1 + (weatherIntensity - 1) * 0.35);
  const directionSpread = blizzard ? 0.025 : heavySnow ? 0.055 : 0.14;
  const particleSystemName = blizzard
    ? 'ground-weather-blizzard'
    : heavySnow ? 'ground-weather-heavy-snow' : 'ground-weather-snow';

  useFrame((_, delta) => {
    elapsedRef.current += delta;
    weatherBlendRef.current = THREE.MathUtils.damp(
      weatherBlendRef.current,
      snowing ? 1 : 0,
      snowing ? 2.2 : 1.5,
      delta,
    );
    camera.getWorldPosition(cameraWorldPosition);
    observerWorldPosition.copy(cameraWorldPosition);
    world.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
      observerWorldPosition.copy(character.visualPosition);
    });

    localUp.copy(observerWorldPosition).normalize();
    if (localUp.lengthSq() <= 0.000001) return;

    if (hasPreviousObserverPositionRef.current) {
      observerTravelDirection.subVectors(observerWorldPosition, previousObserverWorldPosition);
      observerTravelDirection.addScaledVector(
        localUp,
        -observerTravelDirection.dot(localUp),
      );
      if (observerTravelDirection.lengthSq() > 0.0004) {
        observerTravelDirection.normalize();
        if (travelDirectionRef.current.lengthSq() <= 0.000001) {
          travelDirectionRef.current.copy(observerTravelDirection);
        } else {
          travelDirectionRef.current.lerp(observerTravelDirection, 0.18).normalize();
        }
      }
    }
    previousObserverWorldPosition.copy(observerWorldPosition);
    hasPreviousObserverPositionRef.current = true;

    if (groundWeather && elapsedRef.current >= nextWeatherCheckRef.current) {
      const store = useGroundWeatherStore.getState();
      normalizedObserverDirection.copy(observerWorldPosition).normalize();
      store.setObserverDirection([
        normalizedObserverDirection.x,
        normalizedObserverDirection.y,
        normalizedObserverDirection.z,
      ]);
      // Leva-created regions are explicit test overrides. Sampling them together
      // with built-in regions made a stronger built-in weather hide the selected
      // test weather, especially around the spawn where default regions overlap.
      const testSample = getGroundWeatherAt(observerWorldPosition, testRegions);
      const sample = testSample.weather !== WeatherType.Clear
        ? testSample
        : getGroundWeatherAt(observerWorldPosition, GROUND_WEATHER_REGIONS);
      store.setWeather(
        sample.weather,
        sample.intensity,
        sample.regionCount,
      );
      nextWeatherCheckRef.current = elapsedRef.current + 0.1;
    }

    emitterQuaternion.setFromUnitVectors(worldUp, localUp);
    camera.getWorldDirection(cameraForward);
    cameraForward.addScaledVector(localUp, -cameraForward.dot(localUp));
    if (cameraForward.lengthSq() > 0.000001) cameraForward.normalize();
    const cameraDistance = cameraWorldPosition.distanceTo(observerWorldPosition);
    const snowballRadius = useSnowballStore.getState().radius;
    const emitterHeight = THREE.MathUtils.clamp(
      SNOW_EMITTER_HEIGHT + Math.max(0, snowballRadius - 0.5) * 11,
      SNOW_EMITTER_HEIGHT,
      46,
    );
    const snowballGrowth = Math.max(0, snowballRadius - 0.5);
    const cameraExpansion = Math.max(0, cameraDistance - 7) * 2;
    const emitterCoverageRadius = THREE.MathUtils.clamp(
      50 + snowballGrowth * 20 + cameraExpansion,
      50,
      125,
    );
    const coverageScale = Math.sqrt(emitterCoverageRadius / 50);
    const particleSize = blizzard
      ? [0.6 * coverageScale, 2.8 * coverageScale]
      : heavySnow
        ? [0.95 * coverageScale, 2.35 * coverageScale]
        : [0.85 * coverageScale, 2 * coverageScale];
    // Fill the camera frustum with a real 3D particle volume. The particles are
    // spawned in world space and remain behind as the player moves; only the
    // emitter follows the view to keep the whole screen covered.
    emitterWorldPosition.copy(cameraWorldPosition)
      .addScaledVector(cameraForward, Math.max(
        SNOW_EMITTER_FORWARD_OFFSET,
        emitterCoverageRadius * 0.32,
      ))
      .addScaledVector(localUp, emitterHeight * 0.45);
    if (blizzard) {
      stormWindDirection.set(1, 0, 0).applyQuaternion(emitterQuaternion).normalize();
      emitterWorldPosition
        .addScaledVector(stormWindDirection, -emitterCoverageRadius * 0.65)
        .addScaledVector(localUp, emitterHeight * 0.35);
    }

    if (!vfxWarmedUpRef.current) {
      const vfxStore = useVFXStore.getState();
      const systemNames = [
        'ground-weather-snow',
        'ground-weather-heavy-snow',
        'ground-weather-blizzard',
        'ground-weather-blizzard-powder',
      ];
      vfxWarmedUpRef.current = systemNames.every((name) => {
        const particles = vfxStore.getParticles(name);
        if (!particles) return false;
        updateUniformsPartial(
          particles.uniforms as Parameters<typeof updateUniformsPartial>[0],
          { direction: WARMUP_DIRECTION },
        );
        return vfxStore.emit(name, { x: 0, y: 0, z: 0, count: 1 });
      });
    }

    if (!snowing) {
      emittedWeatherKeyRef.current = 'clear';
      emissionAccumulatorRef.current = 0;
      return;
    }

    emissionDirection.set(windSpeed, -fallSpeed, 0)
      .applyQuaternion(emitterQuaternion)
      .normalize();
    const directionOverride = [
      [emissionDirection.x - directionSpread, emissionDirection.x + directionSpread],
      [emissionDirection.y - directionSpread, emissionDirection.y + directionSpread],
      [emissionDirection.z - directionSpread, emissionDirection.z + directionSpread],
    ] as [[number, number], [number, number], [number, number]];
    const vfxStore = useVFXStore.getState();
    const emitAtPlayer = (name: string, count: number) => {
      const particles = vfxStore.getParticles(name);
      if (!particles) return false;
      updateUniformsPartial(
        particles.uniforms as Parameters<typeof updateUniformsPartial>[0],
        {
          direction: directionOverride,
          size: particleSize,
          emitterRadius: [emitterCoverageRadius * 0.35, emitterCoverageRadius],
          emitterDirection: [localUp.x, localUp.y, localUp.z],
        },
      );
      return vfxStore.emit(name, {
        x: emitterWorldPosition.x,
        y: emitterWorldPosition.y,
        z: emitterWorldPosition.z,
        count,
      });
    };
    const emitGroundPowder = (count: number) => {
      const name = 'ground-weather-blizzard-powder';
      const particles = vfxStore.getParticles(name);
      if (!particles) return false;
      groundPowderDirection.copy(stormWindDirection)
        .addScaledVector(localUp, 0.035)
        .normalize();
      const spread = 0.045;
      updateUniformsPartial(
        particles.uniforms as Parameters<typeof updateUniformsPartial>[0],
        {
          direction: [
            [groundPowderDirection.x - spread, groundPowderDirection.x + spread],
            [groundPowderDirection.y - spread, groundPowderDirection.y + spread],
            [groundPowderDirection.z - spread, groundPowderDirection.z + spread],
          ],
          emitterRadius: [3, emitterCoverageRadius * 0.72],
          emitterDirection: [localUp.x, localUp.y, localUp.z],
        },
      );
      groundPowderPosition.copy(observerWorldPosition)
        .addScaledVector(localUp, snowballRadius + 0.35)
        .addScaledVector(cameraForward, emitterCoverageRadius * 0.18);
      return vfxStore.emit(name, {
        x: groundPowderPosition.x,
        y: groundPowderPosition.y,
        z: groundPowderPosition.z,
        count,
      });
    };

    if (emittedWeatherKeyRef.current === 'clear') emittedWeatherKeyRef.current = 'active';

    emissionAccumulatorRef.current += Math.min(delta, 0.05);
    if (emissionAccumulatorRef.current >= emissionBatchInterval) {
      emissionAccumulatorRef.current %= emissionBatchInterval;
      const blendedShardCount = Math.round(shardBatchCount * weatherBlendRef.current);
      if (blendedShardCount > 0) emitAtPlayer(particleSystemName, blendedShardCount);
      if (blizzard) {
        const powderCount = Math.round(
          shardBatchCount * 0.45 * weatherBlendRef.current,
        );
        if (powderCount > 0) emitGroundPowder(powderCount);
      }
    }
  });

  return (
    <>
      {showWeatherAreas && <GroundWeatherRegions />}
      <SnowParticleSystems
        shardGeometry={shardGeometry}
        blizzardGeometry={blizzardGeometry}
      />
    </>
  );
}

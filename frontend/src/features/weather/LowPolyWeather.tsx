import { memo, useLayoutEffect, useMemo, useRef } from 'react';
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
import { useGraphicsRuntime } from '@/features/graphic/settings/GraphicsRuntimeContext';
import GroundWeatherRegions from './GroundWeatherRegions';
import { getGroundWeatherAt, GROUND_WEATHER_REGIONS } from './groundWeatherConfig';
import { WeatherType } from './types';
import { useGroundWeatherStore } from './useGroundWeatherStore';
import { usePlanetUiModeStore } from '@/features/ui/stores/usePlanetUiModeStore';
import { useGpuPreparationRegistration } from '@/features/graphic/gpuPreparation/GpuPreparationRegistry';
import { windUniforms } from './windUniforms';

const worldUp = new THREE.Vector3(0, 1, 0);
const localUp = new THREE.Vector3(0, 1, 0);
const cameraWorldPosition = new THREE.Vector3();
const observerWorldPosition = new THREE.Vector3();
const normalizedObserverDirection = new THREE.Vector3();
const previousObserverWorldPosition = new THREE.Vector3();
const observerTravelDirection = new THREE.Vector3();
const cameraForward = new THREE.Vector3();
const cameraRight = new THREE.Vector3();
const emitterWorldPosition = new THREE.Vector3();
const emissionDirection = new THREE.Vector3();
const snowWindDirection = new THREE.Vector3();
const snowWindSide = new THREE.Vector3();
const particleTargetVelocity = new THREE.Vector3();
const previousParticleTargetVelocity = new THREE.Vector3();
const particleSteeringAcceleration = new THREE.Vector3();
const lightningStartPosition = new THREE.Vector3();
const lightningStrikePosition = new THREE.Vector3();
const lightningDirection = new THREE.Vector3();
const lightningSide = new THREE.Vector3();
const lightningStrikeUp = new THREE.Vector3();
const treeInstanceMatrix = new THREE.Matrix4();
const treeWorldPosition = new THREE.Vector3();
const treeViewPosition = new THREE.Vector3();
const SNOW_EMITTER_HEIGHT = 14;
const SNOW_EMITTER_FORWARD_OFFSET = 13;
const LIGHTNING_SEGMENT_COUNT = 12;
const LIGHTNING_BRANCH_SEGMENT_COUNT = 5;
const WARMUP_DIRECTION = [[0, 0], [-1, -1], [0, 0]] as [
  [number, number],
  [number, number],
  [number, number],
];
const SNOW_SYSTEM_NAMES = [
  'ground-weather-snow',
  'ground-weather-heavy-snow',
  'ground-weather-blizzard',
] as const;
const zeroAcceleration = new THREE.Vector3();

interface SnowSimulationUniforms {
  gravity: { value: THREE.Vector3 };
  turbulenceIntensity: { value: number };
  turbulenceFrequency: { value: number };
}

function scaledParticleCount(count: number, density: number): number {
  return Math.max(1, Math.round(count * density));
}

function setSnowSimulationUniforms(
  vfxStore: ReturnType<typeof useVFXStore.getState>,
  acceleration: THREE.Vector3,
  turbulenceIntensity: number,
  turbulenceFrequency: number,
): boolean {
  let updatedAll = true;
  SNOW_SYSTEM_NAMES.forEach((name) => {
    const particles = vfxStore.getParticles(name);
    if (!particles) {
      updatedAll = false;
      return;
    }
    const uniforms = particles.uniforms as unknown as SnowSimulationUniforms;
    uniforms.gravity.value.copy(acceleration);
    uniforms.turbulenceIntensity.value = turbulenceIntensity;
    uniforms.turbulenceFrequency.value = turbulenceFrequency;
  });
  return updatedAll;
}

const SNOW_MOTION = {
  [WeatherType.Clear]: {
    calmFallSpeed: 0,
    fallWindResponse: 0,
    horizontalWindResponse: 0,
    directionSpread: 0,
    turbulenceBase: 0,
    turbulenceWindResponse: 0,
    turbulenceFrequency: 0.4,
    driftRatio: 0,
    driftInterval: [1, 1],
  },
  [WeatherType.Snow]: {
    calmFallSpeed: 12,
    fallWindResponse: 9,
    horizontalWindResponse: 11,
    directionSpread: 0.3,
    turbulenceBase: 3,
    turbulenceWindResponse: 7,
    turbulenceFrequency: 0.12,
    driftRatio: 0.22,
    driftInterval: [0.45, 1.15],
  },
  [WeatherType.HeavySnow]: {
    calmFallSpeed: 38,
    fallWindResponse: 11,
    horizontalWindResponse: 46,
    directionSpread: 0.22,
    turbulenceBase: 10,
    turbulenceWindResponse: 12,
    turbulenceFrequency: 0.035,
    driftRatio: 0.18,
    driftInterval: [0.3, 0.85],
  },
  [WeatherType.Blizzard]: {
    calmFallSpeed: 95,
    fallWindResponse: 42,
    horizontalWindResponse: 142,
    directionSpread: 0.14,
    turbulenceBase: 32,
    turbulenceWindResponse: 24,
    turbulenceFrequency: 0.009,
    driftRatio: 0.14,
    driftInterval: [0.18, 0.55],
  },
} as const;

function createSnowStreakGeometry(radius: number, lengthScale: number) {
  const geometry = new THREE.OctahedronGeometry(radius, 0);
  geometry.scale(0.48, lengthScale, 0.32);

  const positions = geometry.getAttribute('position');
  for (let index = 0; index < positions.count; index += 1) {
    const y = positions.getY(index) / (radius * lengthScale);
    positions.setX(index, positions.getX(index) + y * radius * 0.18);
    positions.setZ(index, positions.getZ(index) - y * radius * 0.1);
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function createBlizzardFlakeGeometry(radius: number) {
  return createSnowStreakGeometry(radius, 1.4);
}

interface SnowParticleSystemsProps {
  shardGeometry: THREE.BufferGeometry;
  blizzardGeometry: THREE.BufferGeometry;
  lightningGeometry: THREE.BufferGeometry;
  particleDensity: number;
}

// Weather state changes must not re-render the particle systems. r3f-vfx updates
// uniforms for every new array prop, which can stall the WebGPU queue at a boundary.
const SnowParticleSystems = memo(function SnowParticleSystems({
  shardGeometry,
  blizzardGeometry,
  lightningGeometry,
  particleDensity,
}: SnowParticleSystemsProps) {
  return (
    <>
      <VFXParticles
        name="ground-weather-snow"
        geometry={shardGeometry}
        maxParticles={scaledParticleCount(450, particleDensity)}
        autoStart={false}
        startPosition={[[0, 0], [0, 0], [0, 0]]}
        emitterShape={EmitterShape.SPHERE}
        emitterRadius={[10, 28]}
        emitterDirection={[0, 1, 0]}
        speed={[14, 19]}
        gravity={[0, 0, 0]}
        lifetime={[7, 10]}
        size={[0.6, 1.35]}
        colorStart={['#ffffff', '#eaf8ff']}
        colorEnd={['#dceff7', '#ffffff']}
        fadeSize={[0.72, 1]}
        fadeOpacity={[0.86, 0]}
        turbulence={{ intensity: 3, frequency: 0.12, speed: 0.48 }}
        appearance={Appearance.DEFAULT}
        lighting={Lighting.BASIC}
        blending={Blending.NORMAL}
        orientToDirection
        orientAxis="y"
        stretchBySpeed={{ factor: 0.035, maxStretch: 2.2 }}
        side={Side.DOUBLE}
        depthTest
      />
      <VFXParticles
        name="ground-weather-heavy-snow"
        geometry={shardGeometry}
        maxParticles={scaledParticleCount(480, particleDensity)}
        autoStart={false}
        startPosition={[[0, 0], [0, 0], [0, 0]]}
        emitterShape={EmitterShape.SPHERE}
        emitterRadius={[10, 28]}
        emitterDirection={[0, 1, 0]}
        speed={[55, 72]}
        gravity={[0, 0, 0]}
        lifetime={[5, 7]}
        size={[0.65, 1.5]}
        colorStart={['#ffffff', '#e4f5fc']}
        colorEnd={['#d4ebf5', '#ffffff']}
        fadeSize={[0.72, 1]}
        fadeOpacity={[0.92, 0]}
        turbulence={{ intensity: 10, frequency: 0.035, speed: 0.62 }}
        appearance={Appearance.DEFAULT}
        lighting={Lighting.BASIC}
        blending={Blending.NORMAL}
        orientToDirection
        orientAxis="y"
        stretchBySpeed={{ factor: 0.03, maxStretch: 3.4 }}
        side={Side.DOUBLE}
        depthTest
      />
      <VFXParticles
        name="ground-weather-blizzard"
        geometry={blizzardGeometry}
        maxParticles={scaledParticleCount(1500, particleDensity)}
        autoStart={false}
        startPosition={[[0, 0], [0, 0], [0, 0]]}
        emitterShape={EmitterShape.SPHERE}
        emitterRadius={[10, 28]}
        emitterDirection={[0, 1, 0]}
        speed={[260, 340]}
        gravity={[0, 0, 0]}
        lifetime={[1.65, 2.35]}
        size={[0.7, 2]}
        colorStart={['#ffffff', '#dff3fb']}
        colorEnd={['#cde8f3', '#ffffff']}
        fadeSize={[0.8, 1]}
        fadeOpacity={[0.95, 0]}
        turbulence={{ intensity: 32, frequency: 0.009, speed: 0.9 }}
        appearance={Appearance.DEFAULT}
        lighting={Lighting.BASIC}
        blending={Blending.NORMAL}
        orientToDirection
        orientAxis="y"
        stretchBySpeed={{ factor: 0.012, maxStretch: 5 }}
        side={Side.DOUBLE}
        depthTest
      />
      <VFXParticles
        name="ground-weather-lightning"
        geometry={lightningGeometry}
        maxParticles={72}
        autoStart={false}
        emitterShape={EmitterShape.POINT}
        emitterDirection={[0, -1, 0]}
        speed={[155, 210]}
        gravity={[0, 0, 0]}
        lifetime={[0.16, 0.24]}
        size={[0.16, 0.32]}
        colorStart={['#ffffff', '#dff8ff']}
        colorEnd={['#79cfff', '#b8eeff']}
        fadeSize={[1, 0.35]}
        fadeOpacity={[1, 0]}
        appearance={Appearance.DEFAULT}
        lighting={Lighting.BASIC}
        blending={Blending.ADDITIVE}
        orientToDirection
        orientAxis="y"
        stretchBySpeed={{ factor: 0.19, maxStretch: 13 }}
        side={Side.DOUBLE}
        depthTest
        renderOrder={8}
      />
      <VFXParticles
        name="ground-weather-thunder-sparks"
        geometry={shardGeometry}
        maxParticles={96}
        autoStart={false}
        emitterShape={EmitterShape.SPHERE}
        emitterRadius={[0.15, 1.8]}
        emitterSurfaceOnly
        speed={[16, 30]}
        gravity={[0, 0, 0]}
        lifetime={[0.22, 0.48]}
        size={[0.08, 0.28]}
        colorStart={['#ffffff', '#b9edff']}
        colorEnd={['#58bfff', '#dff8ff']}
        fadeSize={[1, 0.08]}
        fadeOpacity={[0.95, 0]}
        appearance={Appearance.DEFAULT}
        lighting={Lighting.BASIC}
        blending={Blending.ADDITIVE}
        orientToDirection
        orientAxis="y"
        stretchBySpeed={{ factor: 0.08, maxStretch: 5 }}
        side={Side.DOUBLE}
        depthTest
        renderOrder={7}
      />
    </>
  );
});

export default function LowPolyWeather({ active = true }: { active?: boolean }) {
  const localWeather = useGroundWeatherStore((state) => state.weather);
  const localIntensity = useGroundWeatherStore((state) => state.intensity);
  const manualWeather = useGroundWeatherStore((state) => state.manualWeather);
  const groundWeather = useGroundWeatherStore((state) => state.groundWeather);
  const showWeatherAreas = useGroundWeatherStore((state) => state.showWeatherAreas);
  const planetUiMode = usePlanetUiModeStore((state) => state.mode);
  const testRegions = useGroundWeatherStore((state) => state.testRegions);
  const effectiveWeather = groundWeather ? localWeather : manualWeather;
  const weatherIntensity = groundWeather ? Math.max(1, localIntensity) : 1;
  const elapsedRef = useRef(0);
  const nextWeatherCheckRef = useRef(0);
  const emissionAccumulatorRef = useRef(0);
  const emittedWeatherKeyRef = useRef('clear');
  const weatherBlendRef = useRef(0);
  const weatherMixRef = useRef({ snow: 0, heavy: 0, blizzard: 0 });
  const smoothedWindSpeedRef = useRef(0);
  const smoothedFallSpeedRef = useRef(12);
  const hasParticleTargetVelocityRef = useRef(false);
  const smoothedDirectionSpreadRef = useRef(0.2);
  const randomDriftRef = useRef(new THREE.Vector2());
  const randomDriftTargetRef = useRef(new THREE.Vector2());
  const nextRandomDriftRef = useRef(0);
  const thunderLightRef = useRef<THREE.PointLight>(null);
  const lightningBoltRef = useRef<THREE.Group>(null);
  const nextThunderRef = useRef(5);
  const thunderFlashAgeRef = useRef(Number.POSITIVE_INFINITY);
  const hasPreviousObserverPositionRef = useRef(false);
  const travelDirectionRef = useRef(new THREE.Vector3());
  const vfxWarmedUpRef = useRef(false);
  const registerGpuPreparation = useGpuPreparationRegistration();
  useLayoutEffect(() => {
    let disposed = false;
    const unregister = registerGpuPreparation?.({
      label: 'Weather particles',
      meshes: [],
      prepare: async () => {
        while (!disposed && !vfxWarmedUpRef.current) {
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        }
      },
      reveal: () => undefined,
    });
    return () => {
      disposed = true;
      unregister?.();
    };
  }, [registerGpuPreparation]);
  const curlNoiseFrameRef = useRef(0);
  const clearUniformsAppliedRef = useRef(false);
  const world = useWorld();
  const camera = useThree((state) => state.camera);
  const scene = useThree((state) => state.scene);
  const graphicsRuntime = useGraphicsRuntime();
  const particleDensity = graphicsRuntime.effective.values.particles.density;
  const shardGeometry = useMemo(() => createSnowStreakGeometry(0.115, 1.8), []);
  const blizzardGeometry = useMemo(() => createBlizzardFlakeGeometry(0.115), []);
  const activeWeatherRegions = useMemo(
    () => testRegions.length > 0
      ? [...GROUND_WEATHER_REGIONS, ...testRegions]
      : GROUND_WEATHER_REGIONS,
    [testRegions],
  );
  const lightningGeometry = useMemo(() => {
    const geometry = new THREE.IcosahedronGeometry(0.12, 0);
    geometry.scale(0.7, 1.6, 0.7);
    geometry.computeVertexNormals();
    return geometry;
  }, []);
  const lightningCoreGeometry = useMemo(
    () => new THREE.CylinderGeometry(0.055, 0.055, 1, 6),
    [],
  );
  const lightningGlowGeometry = useMemo(
    () => new THREE.CylinderGeometry(0.19, 0.19, 1, 6),
    [],
  );
  const lightningCoreMaterial = useMemo(() => new THREE.MeshBasicMaterial({
    color: '#f4fdff',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  }), []);
  const lightningGlowMaterial = useMemo(() => new THREE.MeshBasicMaterial({
    color: '#75d8ff',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  }), []);

  const blizzard = effectiveWeather === WeatherType.Blizzard;
  const heavySnow = effectiveWeather === WeatherType.HeavySnow;
  const snowing = effectiveWeather !== WeatherType.Clear;
  const emissionBatchInterval = 0.12;
  // Keep the steady-state live count below the circular pool capacity. Overlap
  // strengthens weather without allowing intensity=2 to double a saturated pool.
  const overlapRateMultiplier = 1 + (weatherIntensity - 1) * 0.35;
  const snowMotion = SNOW_MOTION[effectiveWeather];

  useFrame((_, delta) => {
    // Allocate and warm every particle system behind the lobby loading screen.
    // Emit inside the planet so warmup never appears in the overview camera.
    if (!vfxWarmedUpRef.current) {
      const vfxStore = useVFXStore.getState();
      const systemNames = [
        'ground-weather-snow',
        'ground-weather-heavy-snow',
        'ground-weather-blizzard',
        'ground-weather-lightning',
        'ground-weather-thunder-sparks',
      ];
      if (systemNames.every((name) => Boolean(vfxStore.getParticles(name)))) {
        vfxWarmedUpRef.current = systemNames.map((name) => {
          const particles = vfxStore.getParticles(name)!;
          updateUniformsPartial(
            particles.uniforms as Parameters<typeof updateUniformsPartial>[0],
            { direction: WARMUP_DIRECTION },
          );
          return vfxStore.emit(name, { x: 0, y: 0, z: 0, count: 1 });
        }).every(Boolean);
      }
    }
    if (!active) {
      hasPreviousObserverPositionRef.current = false;
      if (thunderLightRef.current) thunderLightRef.current.intensity = 0;
      if (lightningBoltRef.current) lightningBoltRef.current.visible = false;
      return;
    }
    elapsedRef.current += delta;
    thunderFlashAgeRef.current += delta;
    const currentWindStrength = Math.max(0, windUniforms.strength.value);
    const dynamicWindSpeed = currentWindStrength * snowMotion.horizontalWindResponse;
    const dynamicFallSpeed = snowMotion.calmFallSpeed
      + currentWindStrength * snowMotion.fallWindResponse;
    const directionSpread = snowMotion.directionSpread
      / (1 + currentWindStrength * 0.28);
    // 날씨 경계와 돌풍 변화 시 눈의 진행 방향을 부드럽게 전환
    smoothedWindSpeedRef.current = THREE.MathUtils.damp(
      smoothedWindSpeedRef.current,
      dynamicWindSpeed,
      1.35,
      delta,
    );
    smoothedFallSpeedRef.current = THREE.MathUtils.damp(
      smoothedFallSpeedRef.current,
      dynamicFallSpeed,
      1.35,
      delta,
    );
    smoothedDirectionSpreadRef.current = THREE.MathUtils.damp(
      smoothedDirectionSpreadRef.current,
      directionSpread,
      0.9,
      delta,
    );
    const weatherMix = weatherMixRef.current;
    weatherMix.snow = THREE.MathUtils.damp(
      weatherMix.snow,
      effectiveWeather === WeatherType.Snow ? 1 : 0,
      0.82,
      delta,
    );
    weatherMix.heavy = THREE.MathUtils.damp(
      weatherMix.heavy,
      heavySnow ? 1 : 0,
      0.82,
      delta,
    );
    weatherMix.blizzard = THREE.MathUtils.damp(
      weatherMix.blizzard,
      blizzard ? 1 : 0,
      0.82,
      delta,
    );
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
      // Built-in and Leva-created regions share the same intersection rule:
      // blizzard > heavy snow > snow > clear.
      const sample = getGroundWeatherAt(observerWorldPosition, activeWeatherRegions);
      store.setWeather(
        sample.weather,
        sample.intensity,
        sample.regionCount,
      );
      nextWeatherCheckRef.current = elapsedRef.current + 0.1;
    }

    camera.getWorldDirection(cameraForward);
    cameraForward.addScaledVector(localUp, -cameraForward.dot(localUp));
    if (cameraForward.lengthSq() > 0.000001) cameraForward.normalize();
    cameraRight.setFromMatrixColumn(camera.matrixWorld, 0);
    cameraRight.addScaledVector(localUp, -cameraRight.dot(localUp));
    if (cameraRight.lengthSq() > 0.000001) cameraRight.normalize();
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
    // Fill the camera frustum with a real 3D particle volume. The particles are
    // spawned in world space and remain behind as the player moves; only the
    // emitter follows the view to keep the whole screen covered.
    emitterWorldPosition.copy(cameraWorldPosition)
      .addScaledVector(cameraForward, Math.max(
        SNOW_EMITTER_FORWARD_OFFSET,
        emitterCoverageRadius * 0.32,
      ))
      .addScaledVector(localUp, emitterHeight * 0.45);
    snowWindDirection.copy(windUniforms.direction.value)
      .addScaledVector(localUp, -windUniforms.direction.value.dot(localUp));
    if (snowWindDirection.lengthSq() <= 0.000001) snowWindDirection.copy(cameraForward);
    snowWindDirection.normalize();
    snowWindSide.crossVectors(localUp, snowWindDirection).normalize();
    if (weatherMix.blizzard > 0.001) {
      emitterWorldPosition
        .addScaledVector(
          snowWindDirection,
          -emitterCoverageRadius * 0.65 * weatherMix.blizzard,
        )
        .addScaledVector(localUp, emitterHeight * 0.35 * weatherMix.blizzard);
    }

    if (!vfxWarmedUpRef.current) {
      const vfxStore = useVFXStore.getState();
      const systemNames = [
        ...SNOW_SYSTEM_NAMES,
        'ground-weather-lightning',
        'ground-weather-thunder-sparks',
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
    const thunderLight = thunderLightRef.current;
    const lightningBolt = lightningBoltRef.current;
    const boltAge = thunderFlashAgeRef.current;
    const boltPrimary = boltAge < 0.11 ? 1 - boltAge / 0.11 : 0;
    const boltReturn = boltAge >= 0.13 && boltAge < 0.25
      ? 0.72 * (1 - (boltAge - 0.13) / 0.12)
      : 0;
    const boltOpacity = Math.max(boltPrimary, boltReturn);
    if (lightningBolt) {
      lightningBolt.visible = boltOpacity > 0.01;
      const coreMaterial = (lightningBolt.children[0] as THREE.Mesh)
        .material as THREE.MeshBasicMaterial;
      const glowMaterial = (lightningBolt.children[LIGHTNING_SEGMENT_COUNT] as THREE.Mesh)
        .material as THREE.MeshBasicMaterial;
      coreMaterial.opacity = boltOpacity;
      glowMaterial.opacity = boltOpacity * 0.34;
    }
    if (thunderLight) {
      const flashAge = thunderFlashAgeRef.current;
      // A sharp primary flash followed by a weaker return stroke feels much
      // more natural than a single linear fade.
      const primaryFlash = flashAge < 0.085 ? 1 - flashAge / 0.085 : 0;
      const returnStroke = flashAge >= 0.13 && flashAge < 0.22
        ? 0.62 * (1 - (flashAge - 0.13) / 0.09)
        : 0;
      thunderLight.intensity = 115 * Math.max(primaryFlash, returnStroke);
    }

    if (blizzard && weatherBlendRef.current > 0.82 && elapsedRef.current >= nextThunderRef.current) {
      lightningSide.copy(cameraRight);
      const visibleTrees: THREE.Vector3[] = [];
      scene.traverse((object) => {
        if (!object.name.startsWith('instanced-tree-')) return;
        const treeMesh = object.children.find(
          (child): child is THREE.InstancedMesh => child instanceof THREE.InstancedMesh,
        );
        if (!treeMesh) return;
        for (let index = 0; index < treeMesh.count; index += 1) {
          treeMesh.getMatrixAt(index, treeInstanceMatrix);
          treeWorldPosition.setFromMatrixPosition(treeInstanceMatrix).applyMatrix4(treeMesh.matrixWorld);
          const distance = treeWorldPosition.distanceTo(observerWorldPosition);
          if (distance < 38 || distance > 105) continue;
          treeViewPosition.copy(treeWorldPosition).project(camera);
          if (
            treeViewPosition.z < -1 || treeViewPosition.z > 1
            || Math.abs(treeViewPosition.x) > 0.82
            || treeViewPosition.y < -0.78 || treeViewPosition.y > 0.7
          ) continue;
          visibleTrees.push(treeWorldPosition.clone());
        }
      });
      if (visibleTrees.length === 0) {
        nextThunderRef.current = elapsedRef.current + 5;
        return;
      }
      lightningStrikePosition.copy(
        visibleTrees[Math.floor(Math.random() * visibleTrees.length)],
      );
      lightningStrikeUp.copy(lightningStrikePosition).normalize();
      // Aim at the upper crown instead of the tree's ground-level instance origin.
      lightningStrikePosition.addScaledVector(lightningStrikeUp, 6.5);
      lightningStartPosition.copy(lightningStrikePosition)
        .addScaledVector(lightningStrikeUp, 76 + Math.random() * 34)
        .addScaledVector(lightningSide, (Math.random() - 0.5) * 10);
      lightningDirection.subVectors(lightningStrikePosition, lightningStartPosition).normalize();

      if (lightningBolt) {
        const points: THREE.Vector3[] = [];
        for (let index = 0; index <= LIGHTNING_SEGMENT_COUNT; index += 1) {
          const progress = index / LIGHTNING_SEGMENT_COUNT;
          const edgeFade = Math.sin(progress * Math.PI);
          const point = new THREE.Vector3().lerpVectors(
            lightningStartPosition,
            lightningStrikePosition,
            progress,
          );
          point
            .addScaledVector(lightningSide, (Math.random() - 0.5) * 3.8 * edgeFade)
            .addScaledVector(cameraForward, (Math.random() - 0.5) * 2.2 * edgeFade);
          points.push(point);
        }
        for (let index = 0; index < LIGHTNING_SEGMENT_COUNT; index += 1) {
          const start = points[index];
          const end = points[index + 1];
          const segmentDirection = new THREE.Vector3().subVectors(end, start);
          const segmentLength = segmentDirection.length();
          const segmentMidpoint = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
          const segmentRotation = new THREE.Quaternion().setFromUnitVectors(
            worldUp,
            segmentDirection.normalize(),
          );
          const core = lightningBolt.children[index] as THREE.Mesh;
          const glow = lightningBolt.children[index + LIGHTNING_SEGMENT_COUNT] as THREE.Mesh;
          const taper = THREE.MathUtils.lerp(1.25, 0.55, index / LIGHTNING_SEGMENT_COUNT);
          [core, glow].forEach((segment) => {
            segment.position.copy(segmentMidpoint);
            segment.quaternion.copy(segmentRotation);
            segment.scale.set(taper, segmentLength, taper);
          });
        }

        const branchStart = points[5];
        const branchEnd = branchStart.clone()
          .addScaledVector(lightningStrikeUp, -15)
          .addScaledVector(lightningSide, (Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * 6))
          .addScaledVector(cameraForward, (Math.random() - 0.5) * 6);
        const branchPoints: THREE.Vector3[] = [];
        for (let index = 0; index <= LIGHTNING_BRANCH_SEGMENT_COUNT; index += 1) {
          const progress = index / LIGHTNING_BRANCH_SEGMENT_COUNT;
          branchPoints.push(
            new THREE.Vector3().lerpVectors(branchStart, branchEnd, progress)
              .addScaledVector(lightningSide, (Math.random() - 0.5) * 1.8 * Math.sin(progress * Math.PI)),
          );
        }
        const branchCoreOffset = LIGHTNING_SEGMENT_COUNT * 2;
        const branchGlowOffset = branchCoreOffset + LIGHTNING_BRANCH_SEGMENT_COUNT;
        for (let index = 0; index < LIGHTNING_BRANCH_SEGMENT_COUNT; index += 1) {
          const start = branchPoints[index];
          const end = branchPoints[index + 1];
          const segmentDirection = new THREE.Vector3().subVectors(end, start);
          const segmentLength = segmentDirection.length();
          const segmentMidpoint = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
          const segmentRotation = new THREE.Quaternion().setFromUnitVectors(
            worldUp,
            segmentDirection.normalize(),
          );
          const taper = THREE.MathUtils.lerp(0.58, 0.16, index / LIGHTNING_BRANCH_SEGMENT_COUNT);
          const branchCore = lightningBolt.children[branchCoreOffset + index] as THREE.Mesh;
          const branchGlow = lightningBolt.children[branchGlowOffset + index] as THREE.Mesh;
          [branchCore, branchGlow].forEach((segment) => {
            segment.position.copy(segmentMidpoint);
            segment.quaternion.copy(segmentRotation);
            segment.scale.set(taper, segmentLength, taper);
          });
        }
      }

      const vfxStore = useVFXStore.getState();
      const boltParticles = vfxStore.getParticles('ground-weather-lightning');
      if (boltParticles) {
        const spread = 0.018;
        updateUniformsPartial(
          boltParticles.uniforms as Parameters<typeof updateUniformsPartial>[0],
          {
            direction: [
              [lightningDirection.x - spread, lightningDirection.x + spread],
              [lightningDirection.y - spread, lightningDirection.y + spread],
              [lightningDirection.z - spread, lightningDirection.z + spread],
            ],
          },
        );
        vfxStore.emit('ground-weather-lightning', {
          x: lightningStartPosition.x,
          y: lightningStartPosition.y,
          z: lightningStartPosition.z,
          count: 7,
        });
      }
      const sparkParticles = vfxStore.getParticles('ground-weather-thunder-sparks');
      if (sparkParticles) {
        updateUniformsPartial(
          sparkParticles.uniforms as Parameters<typeof updateUniformsPartial>[0],
          { emitterDirection: [lightningStrikeUp.x, lightningStrikeUp.y, lightningStrikeUp.z] },
        );
        vfxStore.emit('ground-weather-thunder-sparks', {
          x: lightningStrikePosition.x,
          y: lightningStrikePosition.y,
          z: lightningStrikePosition.z,
          count: 28,
        });
      }
      thunderLight?.position.copy(lightningStrikePosition).addScaledVector(lightningStrikeUp, 8);
      thunderFlashAgeRef.current = 0;
      nextThunderRef.current = elapsedRef.current + 5;
    } else if (!blizzard) {
      nextThunderRef.current = elapsedRef.current + 5;
      thunderFlashAgeRef.current = Number.POSITIVE_INFINITY;
      if (thunderLight) thunderLight.intensity = 0;
    }

    if (!snowing) {
      const vfxStore = useVFXStore.getState();
      if (!clearUniformsAppliedRef.current) {
        clearUniformsAppliedRef.current = setSnowSimulationUniforms(
          vfxStore,
          zeroAcceleration,
          0,
          0,
        );
      }
      hasParticleTargetVelocityRef.current = false;
      randomDriftRef.current.set(0, 0);
      randomDriftTargetRef.current.set(0, 0);
      nextRandomDriftRef.current = elapsedRef.current;
      emittedWeatherKeyRef.current = 'clear';
      emissionAccumulatorRef.current = 0;
      return;
    }
    clearUniformsAppliedRef.current = false;

    if (elapsedRef.current >= nextRandomDriftRef.current) {
      randomDriftTargetRef.current.set(
        THREE.MathUtils.randFloatSpread(2),
        THREE.MathUtils.randFloatSpread(2),
      );
      nextRandomDriftRef.current = elapsedRef.current + THREE.MathUtils.randFloat(
        snowMotion.driftInterval[0],
        snowMotion.driftInterval[1],
      );
    }
    randomDriftRef.current.x = THREE.MathUtils.damp(
      randomDriftRef.current.x,
      randomDriftTargetRef.current.x,
      3.2,
      delta,
    );
    randomDriftRef.current.y = THREE.MathUtils.damp(
      randomDriftRef.current.y,
      randomDriftTargetRef.current.y,
      2.4,
      delta,
    );

    particleTargetVelocity.copy(snowWindDirection)
      .multiplyScalar(smoothedWindSpeedRef.current)
      .addScaledVector(localUp, -smoothedFallSpeedRef.current);
    const baseParticleSpeed = particleTargetVelocity.length();
    particleTargetVelocity
      .addScaledVector(
        snowWindSide,
        baseParticleSpeed * snowMotion.driftRatio * randomDriftRef.current.x,
      )
      .addScaledVector(
        localUp,
        baseParticleSpeed * snowMotion.driftRatio * 0.38 * randomDriftRef.current.y,
      );
    const particleSpeed = particleTargetVelocity.length();
    emissionDirection.copy(particleTargetVelocity).normalize();
    if (!hasParticleTargetVelocityRef.current) {
      previousParticleTargetVelocity.copy(particleTargetVelocity);
      hasParticleTargetVelocityRef.current = true;
    }
    particleSteeringAcceleration.subVectors(
      particleTargetVelocity,
      previousParticleTargetVelocity,
    ).multiplyScalar(1 / Math.max(delta, 0.001));
    previousParticleTargetVelocity.copy(particleTargetVelocity);

    // 컬 노이즈를 격프레임으로 계산하고 강도를 보정해 평균 난류 유지
    const vfxStoreForSteering = useVFXStore.getState();
    const samplesCurlNoise = curlNoiseFrameRef.current % 2 === 0;
    curlNoiseFrameRef.current += 1;
    const turbulenceIntensity = snowMotion.turbulenceBase
      + currentWindStrength * snowMotion.turbulenceWindResponse;
    setSnowSimulationUniforms(
      vfxStoreForSteering,
      particleSteeringAcceleration,
      samplesCurlNoise ? turbulenceIntensity * 2 : 0,
      snowMotion.turbulenceFrequency,
    );
    if (emittedWeatherKeyRef.current === 'clear') emittedWeatherKeyRef.current = 'active';

    emissionAccumulatorRef.current += Math.min(delta, 0.05);
    if (emissionAccumulatorRef.current >= emissionBatchInterval) {
      emissionAccumulatorRef.current %= emissionBatchInterval;
      const blend = weatherBlendRef.current * overlapRateMultiplier;
      const smoothedDirectionSpread = smoothedDirectionSpreadRef.current;
      const directionOverride = [
        [
          emissionDirection.x - smoothedDirectionSpread,
          emissionDirection.x + smoothedDirectionSpread,
        ],
        [
          emissionDirection.y - smoothedDirectionSpread,
          emissionDirection.y + smoothedDirectionSpread,
        ],
        [
          emissionDirection.z - smoothedDirectionSpread,
          emissionDirection.z + smoothedDirectionSpread,
        ],
      ] as [[number, number], [number, number], [number, number]];
      const vfxStore = useVFXStore.getState();
      const emitAtPlayer = (name: string, count: number, size: [number, number]) => {
        const particles = vfxStore.getParticles(name);
        if (!particles) return false;
        updateUniformsPartial(
          particles.uniforms as Parameters<typeof updateUniformsPartial>[0],
          {
            direction: directionOverride,
            speed: [particleSpeed * 0.58, particleSpeed * 1.35],
            size,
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
      const systems: Array<{
        name: string;
        rate: number;
        weight: number;
        size: [number, number];
      }> = [
        {
          name: 'ground-weather-snow',
          rate: 40,
          weight: weatherMix.snow,
          size: [0.6 * coverageScale, 1.35 * coverageScale],
        },
        {
          name: 'ground-weather-heavy-snow',
          rate: 100,
          weight: weatherMix.heavy,
          size: [0.65 * coverageScale, 1.5 * coverageScale],
        },
        {
          name: 'ground-weather-blizzard',
          rate: 560,
          weight: weatherMix.blizzard,
          size: [0.7 * coverageScale, 2 * coverageScale],
        },
      ];
      systems.forEach(({ name, rate, weight, size }) => {
        const count = Math.round(
          rate * particleDensity * emissionBatchInterval * weight * blend,
        );
        if (count > 0) emitAtPlayer(name, count, size);
      });
    }
  });

  return (
    <>
      {planetUiMode === 'development' && showWeatherAreas && <GroundWeatherRegions />}
      <SnowParticleSystems
        shardGeometry={shardGeometry}
        blizzardGeometry={blizzardGeometry}
        lightningGeometry={lightningGeometry}
        particleDensity={particleDensity}
      />
      <pointLight
        ref={thunderLightRef}
        color="#b9eaff"
        intensity={0}
        distance={105}
        decay={1.65}
      />
      <group ref={lightningBoltRef} visible={false}>
        {Array.from({ length: LIGHTNING_SEGMENT_COUNT }, (_, index) => (
          <mesh
            key={`lightning-core-${index}`}
            geometry={lightningCoreGeometry}
            material={lightningCoreMaterial}
            renderOrder={10}
          />
        ))}
        {Array.from({ length: LIGHTNING_SEGMENT_COUNT }, (_, index) => (
          <mesh
            key={`lightning-glow-${index}`}
            geometry={lightningGlowGeometry}
            material={lightningGlowMaterial}
            renderOrder={9}
          />
        ))}
        {Array.from({ length: LIGHTNING_BRANCH_SEGMENT_COUNT }, (_, index) => (
          <mesh
            key={`lightning-branch-core-${index}`}
            geometry={lightningCoreGeometry}
            material={lightningCoreMaterial}
            renderOrder={10}
          />
        ))}
        {Array.from({ length: LIGHTNING_BRANCH_SEGMENT_COUNT }, (_, index) => (
          <mesh
            key={`lightning-branch-glow-${index}`}
            geometry={lightningGlowGeometry}
            material={lightningGlowMaterial}
            renderOrder={9}
          />
        ))}
      </group>
    </>
  );
}

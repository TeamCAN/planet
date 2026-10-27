/* eslint-disable react-hooks/immutability -- R3F 프레임에서 Three.js 객체 직접 갱신 */
import { Canvas, events as createPointerEvents, useFrame, useThree } from "@react-three/fiber";
import { Environment, KeyboardControls, useProgress } from "@react-three/drei";
import { useRapier } from "@react-three/rapier";
import { memo, Suspense, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { WebGPURenderer } from 'three/webgpu';
import type { World } from '@dimforge/rapier3d-compat';
import { createWebGPURenderer } from "@/features/graphic/renderer/createWebGPURenderer";
import GraphicsRuntimeBridge from "@/features/graphic/settings/GraphicsRuntimeBridge";
import PlanetGeometryBoundary from "@/features/planet/PlanetGeometryBoundary";
import { TRANSITION_MS, useEntryUiStore } from "@/scenes/stores/useEntryUiStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import SnowyPlanetWorldRenderer from "@/features/planet/snow/rendering/SnowyPlanetWorldRenderer";
import { getEmberTerrainChunks, sampleEmberElevation } from "@/features/planet/ember/emberTerrain";
import { EmberTerrainPreviewRenderer } from "@/features/planet/ember/EmberPlanetWorldRenderer";
import EmberVegetation from "@/features/planet/ember/EmberVegetation";
import EmberGrass from "@/features/planet/ember/EmberGrass";
import WaterRenderer from "@/features/planet/WaterRenderer";
import { SnowAtmosphere } from "@/features/planet/snow/rendering/SnowAtmosphere";
import { planetSettings } from "@/features/planet/constants";
import { useSpawnStore } from "@/features/spawn/stores/useSpawnStore";
import { cameraSettings } from "@/features/camera/constants";
import { snowballSettings } from "@/features/snowball/constants";
import { resolveSpawnPositionFromTerrain } from "@/features/spawn/playerSpawn";
import { useLoadingStore } from "@/features/ui/stores/useLoadingStore";
import { COLLISION_GROUPS, keyboardControlMap } from "@/global/constants";
import { PhysicsService } from "@/global/utils/PhysicsService";
import { PhysicsWrapper } from "@/global/components/PhysicsWrapper";
import BasicCameraRenderer from "@/features/camera/BasicCameraRenderer";
import DebugCameraRenderer from "@/features/camera/DebugCameraRenderer";
import { beginBasicCameraHandoff, clampCameraOutsideWater } from "@/core/systems/updateBasicCameraPosition";
import { remapLandingView } from "@/features/camera/landingView";
import { EmberPlanetGameplaySystems } from "@/scenes/EmberPlanetScene";
import EmberPlanetWorldRenderer from "@/features/planet/ember/EmberPlanetWorldRenderer";
import { SnowPlanetGameplaySystems } from "@/scenes/SnowPlanetScene";
import { SnowyPlanetIcePhysics, SnowyPlanetTerrainPhysics } from "@/features/planet/snow/rendering/SnowyPlanetRenderer";
import { SnowSurfaceProvider } from "@/features/planet/snow/rendering/SnowSurfaceProvider";
import { ENTRY_PLANET_CONTENT_ORIENTATION } from "@/scenes/entry/entryPlanetOrientation";
import {
  getEntryPlanetMotion,
  getEntryPlanetSpin,
  setEntryPlanetSpin,
  completeEntryPlanetMotion,
  syncEntryPlanetMotionForScene,
} from "@/scenes/entry/entryPlanetTransitionState";
import { CameraSound } from "@/features/audio/CameraSound";
import { AudioManager } from "@/features/audio/AudioManager";
import { DEFAULT_TIME_CONFIG, TIME_FOG_COLORS, TIME_LIGHT_COLORS } from "@/features/time/constants";
import { calculateOrbitPoint, classifyTimeOfDay, getOrbitProgress, getSolarColorWeights, isSolarElevationRising } from "@/features/time/timeMath";
import { getSharedTimeSeconds, getTimeScale, setTimeScale } from "@/features/time/timeRuntime";
import { useTimeStore } from "@/features/time/stores/useTimeStore";
import { usePlayerStatsStore } from "@/features/player/stores/usePlayerStatsStore";
import PostProcessingManager from "@/features/graphic/postprocessing/PostProcessingManager";
import GpuPreparationProvider from "@/features/graphic/gpuPreparation/GpuPreparationProvider";
import ShaderCompileTracker from "@/global/components/canvas/helpers/ShaderCompileTracker";
import ScenePreparationTracker from "@/global/components/canvas/helpers/ScenePreparationTracker";
import { useLevaRuntimeStore } from "@/global/stores/useLevaRuntimeStore";
import { CelestialVisuals, SunPositionGizmo, getTimeLightState, TimeSystem } from "@/features/time";
import CloudField from "@/features/cloud/CloudField";
import { LowPolyWeather } from "@/features/weather";
import { ObjectColliderStreaming } from "@/features/planet/objects/rendering/ObjectColliderStreaming";
import { useObjectCollidersReady } from "@/features/planet/objects/rendering/ObjectColliderStreamingContext";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import { isLandingPlayerPrepared, prepareLandingScene, withCameraView, withLandingSceneView } from "@/features/graphic/gpuPreparation/landingScenePreparation";
import { compileSceneView, prepareSceneView, prepareSceneDepthView } from "@/features/graphic/gpuPreparation/sceneViewPreparation";
import LandingPerformanceTracker from "@/global/components/canvas/helpers/LandingPerformanceTracker";
import SceneMonitor from "@/global/components/canvas/helpers/SceneMonitor";
import { CSMProvider } from "@/features/shadow/CSMProvider";
import { useDevelopmentMode } from "@/features/ui/hooks/useDevelopmentMode";
import { arePlanetSelectPreviewMeshesReady, PLANET_SELECT_PREVIEW_VARIANTS, preparePlanetSelectVisuals } from "@/features/graphic/gpuPreparation/planetSelectPreparation";
import { prepareSceneInBatches } from '@/features/graphic/gpuPreparation/sceneBatchPreparation';
import { withPreparationOutput } from '@/features/graphic/gpuPreparation/preparationOutput';
import { SnowDepthField } from '@/features/planet/snow/depth/SnowDepthField';
import { useGpuPreparationRegistration } from '@/features/graphic/gpuPreparation/GpuPreparationRegistry';
import { celestialVisualScene } from '@/features/time/celestialScene';
import { markLoading } from '@/global/utils/loadingMetrics';
import { LOBBY_SKYBOX_FILES } from '@/scenes/lobbyAssets';
import { isGameplayBackgroundObject, withGameplayBackground } from '@/features/graphic/gpuPreparation/gameplayBackgroundPreparation';
import { yieldToLoadingTask } from '@/global/utils/loadingScheduler';
import { enqueueGpuPreparation } from '@/features/graphic/gpuPreparation/preparationQueue';

const PLANET_SCALE = 0.68;
const PLANET_SELECT_SCALE = 0.84;
const LOBBY_CAMERA_POSITION: [number, number, number] = [0, 130, 1560];
const IDENTITY_QUATERNION = new THREE.Quaternion();
const UNIT_PLANET_SCALE = new THREE.Vector3(1, 1, 1);
const LANDING_HANDOFF_MS = 1;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const shortestAngleDelta = (from: number, to: number) =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from));
const easeInOut = (value: number) => value * value * (3 - 2 * value);
const smootherStep = (value: number) => value * value * value
  * (value * (value * 6 - 15) + 10);
const ENTRY_OVERVIEW_SWEEP = 270;
const ENTRY_OVERVIEW_HEIGHT = 310;
const ENTRY_OVERVIEW_DISTANCE = 720;
const ENTRY_OVERVIEW_END = 0.61;
const ENTRY_ROTATION_END = 0.82;
const ENTRY_TIME_SCALE = 2;

function prepareLandingCamera(world: World) {
  const currentScene = useSceneStore.getState().currentScene;
  const ember = currentScene === 'EMBER_PLANET'
    || (currentScene !== 'PLANET' && useEntryUiStore.getState().selectedPlanetIndex === 1);
  const spawn = useSpawnStore.getState();
  if (!spawn.landingPosition || !spawn.landingDirection) return null;
  const direction = new THREE.Vector3(...spawn.landingDirection).normalize();
  const position = new THREE.Vector3(...spawn.landingPosition);
  const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(rotation).normalize();
  const right = new THREE.Vector3().crossVectors(forward, direction).normalize();
  const up = new THREE.Vector3().crossVectors(right, forward).normalize();
  const cameraRotation = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(right, up, forward.clone().negate()),
  );
  const lookAt = position.clone().addScaledVector(direction, cameraSettings.yOffset);
  const cameraPosition = lookAt.clone().add(new THREE.Vector3(
    0, 0, cameraSettings.initialDistance
      + (ember ? 0 : snowballSettings.initialRadius * cameraSettings.radiusDistanceMultiplier),
  ).applyQuaternion(cameraRotation));
  const cameraDirection = cameraPosition.clone().normalize();
  const cameraGround = ember
    ? cameraDirection.clone().multiplyScalar(planetSettings.radius + sampleEmberElevation(cameraDirection.x, cameraDirection.y, cameraDirection.z)).toArray()
    : resolveSpawnPositionFromTerrain(cameraDirection);
  if (cameraGround) {
    const minimumRadius = Math.hypot(...cameraGround) + 2.5;
    if (cameraPosition.length() < minimumRadius) cameraPosition.setLength(minimumRadius);
  }
  if (!ember) cameraPosition.copy(PhysicsService.clampDistanceByObstacles(
    world, lookAt, cameraPosition, undefined, COLLISION_GROUPS.GROUND_RAY_FILTER,
  ));
  clampCameraOutsideWater(cameraPosition, direction);
  return { position: cameraPosition.toArray(), lookAt: lookAt.toArray(), up: up.toArray() };
}

const _lobbySunPosition = new THREE.Vector3();
const _lobbyObserverNormal = new THREE.Vector3();
const _lobbyTargetBackground = new THREE.Color();
const _lobbyTargetFog = new THREE.Color();
const _lobbySunColor = new THREE.Color();
const _lobbySunNight = new THREE.Color(TIME_LIGHT_COLORS.night);
const _lobbySunHorizon = new THREE.Color(TIME_LIGHT_COLORS.horizon);
const _lobbySunDay = new THREE.Color(TIME_LIGHT_COLORS.day);
const _lobbyMoonColor = new THREE.Color(TIME_LIGHT_COLORS.moon);
const _lobbyMoonPosition = new THREE.Vector3();
const _lobbyBackgroundNight = new THREE.Color(TIME_LIGHT_COLORS.backgroundNight);
const _lobbyBackgroundDawn = new THREE.Color(TIME_LIGHT_COLORS.backgroundDawn);
const _lobbyBackgroundDusk = new THREE.Color(TIME_LIGHT_COLORS.backgroundDusk);
const _lobbyBackgroundDay = new THREE.Color(TIME_LIGHT_COLORS.backgroundDay);
const _lobbyGroundNight = new THREE.Color(TIME_LIGHT_COLORS.groundNight);
const _lobbyGroundHorizon = new THREE.Color(TIME_LIGHT_COLORS.groundHorizon);
const _lobbyGroundDay = new THREE.Color(TIME_LIGHT_COLORS.groundDay);
const _lobbyTargetGround = new THREE.Color();
const _lobbyFogNight = new THREE.Color(TIME_FOG_COLORS.night);
const _lobbyFogDawn = new THREE.Color(TIME_FOG_COLORS.dawn);
const _lobbyFogDay = new THREE.Color(TIME_FOG_COLORS.day);
const _lobbyFogDusk = new THREE.Color(TIME_FOG_COLORS.dusk);
const lobbyDaylight = { current: 1 };
const lobbyPlanetOrientation = new THREE.Quaternion();
const lobbySunLightState = {
  position: new THREE.Vector3(900, 1050, 1250),
  target: new THREE.Vector3(),
  color: new THREE.Color(TIME_LIGHT_COLORS.day),
  intensity: 2.1,
  shadowIntensity: 0,
};
const getLobbySunLightState = () => lobbySunLightState;

/** Keeps the lobby sky on the same shared solar clock and palette as Planet. */
function LobbyTimeSky({ active = true }: { active?: boolean }) {
  const moonlightRef = useRef<THREE.DirectionalLight>(null);
  const ambientRef = useRef<THREE.AmbientLight>(null);
  const hemisphereRef = useRef<THREE.HemisphereLight>(null);
  const sunRef = useRef<THREE.Group>(null);
  const sunCoreMaterialRef = useRef<THREE.MeshBasicMaterial>(null);
  const sunGlowMaterialRef = useRef<THREE.MeshBasicMaterial>(null);
  const currentScene = useSceneStore((state) => state.currentScene);
  const storeUpdateRef = useRef(0);

  useEffect(() => {
    if (currentScene !== "ENTRY") return;
    const previousTimeScale = getTimeScale();
    setTimeScale(ENTRY_TIME_SCALE);
    return () => setTimeScale(previousTimeScale);
  }, [currentScene]);

  useFrame((state, delta) => {
    if (!active) {
      if (moonlightRef.current) moonlightRef.current.intensity = 0;
      return;
    }
    const progress = getOrbitProgress(getSharedTimeSeconds(), DEFAULT_TIME_CONFIG.dayDuration);
    calculateOrbitPoint(progress, DEFAULT_TIME_CONFIG, _lobbySunPosition);

    // Before gameplay starts, light the preview from the same surface point at
    // which the player will land. This keeps the solar elevation, brightness,
    // fog and color grading unchanged when PLANET becomes active.
    const observerPosition = useSpawnStore.getState().landingPosition
      ?? usePlayerStatsStore.getState().position;
    _lobbyObserverNormal.fromArray(observerPosition);
    if (_lobbyObserverNormal.lengthSq() < 0.000001) _lobbyObserverNormal.set(0, 1, 0);
    _lobbyObserverNormal.normalize();

    _lobbySunPosition.normalize();
    const elevation = _lobbyObserverNormal.dot(_lobbySunPosition);
    const isRising = isSolarElevationRising(
      _lobbySunPosition,
      _lobbyObserverNormal,
      DEFAULT_TIME_CONFIG.orbitAxis,
      useTimeStore.getState().isRising,
    );
    // Local solar elevation stays constant while the miniature is rotated into
    // the final world frame. Direct and environment light follow that frame.
    _lobbySunPosition.applyQuaternion(lobbyPlanetOrientation);
    state.scene.environmentRotation.setFromQuaternion(lobbyPlanetOrientation);

    const { daylight, twilight: horizon } = getSolarColorWeights(elevation);
    const moonlight = 1 - THREE.MathUtils.smoothstep(elevation, -0.42, -0.08);
    const blend = 1 - Math.exp(-delta * 1.8);
    lobbyDaylight.current = daylight;

    _lobbySunColor
      .copy(_lobbySunNight)
      .lerp(_lobbySunDay, daylight)
      .lerp(_lobbySunHorizon, horizon * 0.86);
    const entry = useEntryUiStore.getState();
    const shadowsReady = currentScene === "PLANET" && entry.phase === "idle";
    lobbySunLightState.shadowIntensity = THREE.MathUtils.damp(
      lobbySunLightState.shadowIntensity,
      shadowsReady ? 1 : 0,
      shadowsReady ? 3 : 8,
      Math.min(delta, 0.1),
    );
    lobbySunLightState.position.copy(_lobbySunPosition).multiplyScalar(3600);
    lobbySunLightState.color.lerp(_lobbySunColor, blend);
    lobbySunLightState.intensity = THREE.MathUtils.lerp(
      lobbySunLightState.intensity,
      daylight * 2.35 + horizon * 1.05,
      blend,
    );
    if (moonlightRef.current) {
      _lobbyMoonPosition.copy(_lobbySunPosition).negate().multiplyScalar(3200);
      moonlightRef.current.position.copy(_lobbyMoonPosition);
      moonlightRef.current.color.copy(_lobbyMoonColor);
      moonlightRef.current.intensity = THREE.MathUtils.lerp(
        moonlightRef.current.intensity,
        moonlight * 1.55,
        blend,
      );
    }
    if (ambientRef.current) {
      ambientRef.current.color.lerp(_lobbySunColor, blend * 0.35);
      ambientRef.current.intensity = THREE.MathUtils.lerp(
        ambientRef.current.intensity,
        THREE.MathUtils.lerp(0.36, 0.14, daylight) + horizon * 0.12,
        blend,
      );
    }
    if (hemisphereRef.current) {
      hemisphereRef.current.position.set(0, 1, 0).applyQuaternion(lobbyPlanetOrientation);
      hemisphereRef.current.color.lerp(_lobbyTargetBackground, blend);
      _lobbyTargetGround.copy(_lobbyGroundNight)
        .lerp(_lobbyGroundDay, daylight)
        .lerp(_lobbyGroundHorizon, horizon * 0.7);
      hemisphereRef.current.groundColor.lerp(_lobbyTargetGround, blend);
      hemisphereRef.current.intensity =
        THREE.MathUtils.lerp(0.68, 1.18, daylight) + horizon * 0.24;
    }
    if (sunRef.current) {
      sunRef.current.position.copy(_lobbySunPosition).multiplyScalar(7200);
      sunRef.current.lookAt(state.camera.position);
      sunRef.current.visible = currentScene === "ENTRY" && elevation > -0.16;
    }
    const sunOpacity = THREE.MathUtils.smoothstep(elevation, -0.16, 0.02);
    if (sunCoreMaterialRef.current) {
      sunCoreMaterialRef.current.color.copy(_lobbySunColor);
      sunCoreMaterialRef.current.opacity = sunOpacity * 0.92;
    }
    if (sunGlowMaterialRef.current) {
      sunGlowMaterialRef.current.color.copy(_lobbySunColor);
      sunGlowMaterialRef.current.opacity = sunOpacity * (0.1 + horizon * 0.12);
    }

    _lobbyTargetBackground
      .copy(_lobbyBackgroundNight)
      .lerp(_lobbyBackgroundDay, daylight)
      .lerp(isRising ? _lobbyBackgroundDawn : _lobbyBackgroundDusk, horizon * 0.84);
    if (state.scene.background instanceof THREE.Color) {
      state.scene.background.lerp(_lobbyTargetBackground, blend);
    }

    _lobbyTargetFog
      .copy(_lobbyFogNight)
      .lerp(_lobbyFogDay, daylight)
      .lerp(isRising ? _lobbyFogDawn : _lobbyFogDusk, horizon * 0.84);
    if (state.scene.fog instanceof THREE.Fog) {
      state.scene.fog.color.lerp(_lobbyTargetFog, blend);
    }

    storeUpdateRef.current += delta;
    if (storeUpdateRef.current >= 0.15) {
      storeUpdateRef.current = 0;
      useTimeStore.getState().setTime({
        phase: classifyTimeOfDay(elevation, isRising, DEFAULT_TIME_CONFIG),
        solarElevation: elevation,
        orbitProgress: progress,
        isRising,
      });
    }
  }, -1.5);

  return (
    <>
      <directionalLight name="lobby-moon-light" visible={active} ref={moonlightRef} position={[-900, -1050, -1250]}
        color={TIME_LIGHT_COLORS.moon} intensity={0} />
      <ambientLight name="shared-time-ambient" ref={ambientRef} color={TIME_LIGHT_COLORS.ambientNight} intensity={0.36} />
      <hemisphereLight name="shared-time-hemisphere" ref={hemisphereRef} color={TIME_LIGHT_COLORS.skyDay}
        groundColor={TIME_LIGHT_COLORS.groundDay} intensity={1.1} />
      <group ref={sunRef} renderOrder={-2} visible={active}>
        <mesh>
          <circleGeometry args={[82, 48]} />
          <meshBasicMaterial ref={sunCoreMaterialRef} transparent opacity={0} depthWrite={false} />
        </mesh>
        <mesh position={[0, 0, -2]}>
          <circleGeometry args={[190, 48]} />
          <meshBasicMaterial ref={sunGlowMaterialRef} transparent opacity={0} depthWrite={false}
            blending={THREE.AdditiveBlending} />
        </mesh>
      </group>
    </>
  );
}

function seeded(seed: number) {
  const value = Math.sin(seed * 17.17) * 43758.5453;
  return value - Math.floor(value);
}

function Stars() {
  const farRef = useRef<THREE.Points>(null);
  const nearRef = useRef<THREE.Points>(null);
  const farMaterialRef = useRef<THREE.PointsMaterial>(null);
  const nearMaterialRef = useRef<THREE.PointsMaterial>(null);
  const geometries = useMemo(() => {
    const createLayer = (count: number, minRadius: number, radiusSpread: number, seedOffset: number) => {
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
        const theta = seeded(seedOffset + index * 3 + 1) * Math.PI * 2;
        const phi = Math.acos(2 * seeded(seedOffset + index * 3 + 2) - 1);
        const radius = minRadius + seeded(seedOffset + index * 3 + 3) * radiusSpread;
      positions[index * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[index * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      positions[index * 3 + 2] = radius * Math.cos(phi);
    }
    const result = new THREE.BufferGeometry();
    result.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return result;
    };
    return {
      far: createLayer(210, 6200, 6800, 0),
      near: createLayer(54, 2600, 2600, 900),
    };
  }, []);

  useEffect(() => () => {
    geometries.far.dispose();
    geometries.near.dispose();
  }, [geometries]);

  useFrame((_, delta) => {
    if (farRef.current) farRef.current.rotation.y += delta * 0.0015;
    if (nearRef.current) {
      nearRef.current.rotation.y += delta * 0.004;
      nearRef.current.rotation.x += delta * 0.0007;
    }
    const nightVisibility = 1 - lobbyDaylight.current;
    if (farMaterialRef.current) {
      farMaterialRef.current.opacity = THREE.MathUtils.lerp(0.035, 0.36, nightVisibility);
    }
    if (nearMaterialRef.current) {
      nearMaterialRef.current.opacity = THREE.MathUtils.lerp(0.045, 0.52, nightVisibility);
    }
  });

  return (
    <group name="layered-stars">
      <points ref={farRef} geometry={geometries.far}>
        <pointsMaterial ref={farMaterialRef} color="#e7f1ff" size={5.2} sizeAttenuation transparent opacity={0.36} />
      </points>
      <points ref={nearRef} geometry={geometries.near}>
        <pointsMaterial ref={nearMaterialRef} color="#ffffff" size={8.5} sizeAttenuation transparent opacity={0.52} />
      </points>
    </group>
  );
}

function PlanetRevealVeil() {
  const meshRef = useRef<THREE.Mesh>(null);
  const materialRef = useRef<THREE.MeshBasicMaterial>(null);
  const startRef = useRef<number | null>(null);
  useFrame(() => {
    const now = performance.now();
    startRef.current ??= now;
    const progress = clamp01((now - startRef.current) / 280);
    if (materialRef.current) materialRef.current.opacity = Math.pow(1 - progress, 2);
    if (meshRef.current && progress >= 1) meshRef.current.visible = false;
  });
  return (
    <mesh ref={meshRef} renderOrder={8}>
      <icosahedronGeometry args={[431, 5]} />
      <meshBasicMaterial
        ref={materialRef}
        color="#dfeefa"
        transparent
        opacity={1}
        depthWrite={false}
      />
    </mesh>
  );
}
function GamePlanetMiniature({ physicsPrepared, emberPrepared }: { physicsPrepared: boolean; emberPrepared: boolean }) {
  const screenWidth = useThree((state) => state.size.width);
  const camera = useThree((state) => state.camera);
  const { world: rapierWorld } = useRapier();
  const groupRef = useRef<THREE.Group>(null);
  const spinGroupRef = useRef<THREE.Group>(null);
  const planetContentRef = useRef<THREE.Group>(null);
  const sweepLightRef = useRef<THREE.PointLight>(null);
  const lobbyPlanetIndex = useEntryUiStore((state) => state.selectedPlanetIndex);
  const lobbyPhase = useEntryUiStore((state) => state.phase);
  const currentScene = useSceneStore((state) => state.currentScene);
  const selectedPlanetIndex = currentScene === 'EMBER_PLANET' ? 1 : currentScene === 'PLANET' ? 0 : lobbyPlanetIndex;
  const isGameplay = currentScene === "PLANET" || currentScene === "EMBER_PLANET";
  const planetCullingActive = isGameplay || lobbyPhase === 'launching';
  const spinRef = useRef(getEntryPlanetSpin());
  const sideRef = useRef(420);
  const initialPresence = currentScene === "PLANET_SELECT" || currentScene === "SESSION_SELECT" ? 1 : 0;
  const presenceRef = useRef(initialPresence);
  const motionVersionRef = useRef(getEntryPlanetMotion().version);
  const motionStartRef = useRef(0);
  const motionFromRef = useRef(initialPresence);
  const sweepStartRef = useRef<number | null>(null);
  // A restored game may already have its player camera active here. The lobby
  // home must be authored independently of whichever camera mounted first.
  const cameraHomePositionRef = useRef(new THREE.Vector3(...LOBBY_CAMERA_POSITION));
  const cameraHomeLookRef = useRef(new THREE.Vector3(0, 0, 0));
  const cameraPositionRef = useRef(new THREE.Vector3());
  const cameraLookRef = useRef(new THREE.Vector3());
  const overviewCameraOffsetRef = useRef(new THREE.Vector3());
  const cameraLookAtMatrixRef = useRef(new THREE.Matrix4());
  const cameraTargetQuaternionRef = useRef(new THREE.Quaternion());
  const landingStartRef = useRef(new THREE.Vector3());
  const landingEndRef = useRef(new THREE.Vector3());
  const landingCenterRef = useRef(new THREE.Vector3());
  const landingSurfaceRef = useRef(new THREE.Vector3());
  const landingNormalRef = useRef(new THREE.Vector3());
  const landingStartUpRef = useRef(new THREE.Vector3(0, 1, 0));
  const landingEndUpRef = useRef(new THREE.Vector3(0, 1, 0));
  const landingUpRotationRef = useRef(new THREE.Quaternion());
  const landingUpStepRef = useRef(new THREE.Quaternion());
  const landingStartDirectionRef = useRef(new THREE.Vector3());
  const landingEndDirectionRef = useRef(new THREE.Vector3());
  const landingOrbitRef = useRef(new THREE.Quaternion());
  const landingOrbitStepRef = useRef(new THREE.Quaternion());
  const landingDirectionStepRef = useRef(new THREE.Vector3());
  const landingFrameInverseRef = useRef(new THREE.Matrix4());
  const landingFrameRemapRef = useRef(new THREE.Matrix4());
  const landingGroupPositionRef = useRef(new THREE.Vector3());
  const landingGroupRotationRef = useRef(new THREE.Quaternion());
  const landingGroupScaleRef = useRef(new THREE.Vector3());
  const landingSpinRotationRef = useRef(new THREE.Quaternion());
  const landingContentRotationRef = useRef(new THREE.Quaternion());
  const returnStartRef = useRef(new THREE.Vector3());
  const returnStartLookRef = useRef(new THREE.Vector3());
  const returnStartUpRef = useRef(new THREE.Vector3());
  const returnEndUpRef = useRef(new THREE.Vector3(0, 1, 0));
  const returnStartDirectionRef = useRef(new THREE.Vector3());
  const returnEndDirectionRef = useRef(new THREE.Vector3());
  const returnOrbitRef = useRef(new THREE.Quaternion());
  const returnOrbitStepRef = useRef(new THREE.Quaternion());
  const returnDirectionStepRef = useRef(new THREE.Vector3());
  const returnStartFovRef = useRef(75);
  const returnStartSpinRef = useRef(0);
  const returnEndSpinRef = useRef(0);
  const returnMotionVersionRef = useRef(-1);
  const landingPhysicsPreparedRef = useRef(false);
  const wasGameplayRef = useRef(isGameplay);

  useFrame((_, delta) => {
    const group = groupRef.current;
    const spinGroup = spinGroupRef.current;
    if (!group || !spinGroup) return;
    const now = performance.now();
    sweepStartRef.current ??= now;
    const motion = getEntryPlanetMotion();
    if (isGameplay && motion.target === 4) {
      if (returnMotionVersionRef.current !== motion.version) {
        returnMotionVersionRef.current = motion.version;
        motionStartRef.current = now;
        returnStartRef.current.copy(camera.position);
        returnStartUpRef.current.copy(camera.up).normalize();
        returnStartLookRef.current
          .set(0, 0, -1)
          .applyQuaternion(camera.quaternion)
          .multiplyScalar(80)
          .add(camera.position);
        returnStartDirectionRef.current.copy(returnStartRef.current).normalize();
        returnEndDirectionRef.current.copy(cameraHomePositionRef.current).normalize();
        returnOrbitRef.current.setFromUnitVectors(
          returnStartDirectionRef.current,
          returnEndDirectionRef.current,
        );
        returnStartFovRef.current = camera instanceof THREE.PerspectiveCamera ? camera.fov : 75;
        returnStartSpinRef.current = spinGroup.rotation.y;
        returnEndSpinRef.current = returnStartSpinRef.current
          + shortestAngleDelta(returnStartSpinRef.current, spinRef.current);
      }

      const rawReturnProgress = clamp01(
        (now - motionStartRef.current) / TRANSITION_MS.planetReturn,
      );
      const returnProgress = smootherStep(rawReturnProgress);

      // Converge the gameplay planet itself to the exact transform used by
      // PLANET_SELECT. This prevents a position/scale/orientation pop when the
      // scene key changes on the final frame.
      group.position.set(0, Math.sin(now * 0.00065) * 7 * returnProgress, THREE.MathUtils.lerp(0, 35, returnProgress));
      group.rotation.set(
        THREE.MathUtils.lerp(0, 0.2, returnProgress),
        0,
        THREE.MathUtils.lerp(0, -0.15, returnProgress),
      );
      group.scale.setScalar(THREE.MathUtils.lerp(1, PLANET_SELECT_SCALE, returnProgress));
      spinGroup.rotation.set(
        0,
        THREE.MathUtils.lerp(returnStartSpinRef.current, returnEndSpinRef.current, returnProgress),
        0,
      );
      planetContentRef.current?.quaternion.slerpQuaternions(
        IDENTITY_QUATERNION,
        ENTRY_PLANET_CONTENT_ORIENTATION,
        returnProgress,
      );

      returnOrbitStepRef.current.identity().slerp(returnOrbitRef.current, returnProgress);
      returnDirectionStepRef.current
        .copy(returnStartDirectionRef.current)
        .applyQuaternion(returnOrbitStepRef.current)
        .normalize();
      const returnRadius = THREE.MathUtils.lerp(
        returnStartRef.current.length(),
        cameraHomePositionRef.current.length(),
        returnProgress,
      ) + Math.sin(Math.PI * returnProgress) * 180;
      camera.position.copy(returnDirectionStepRef.current).multiplyScalar(returnRadius);
      cameraLookRef.current
        .copy(returnStartLookRef.current)
        .lerp(cameraHomeLookRef.current, returnProgress);
      camera.up.copy(returnStartUpRef.current).lerp(returnEndUpRef.current, returnProgress).normalize();
      cameraLookAtMatrixRef.current.lookAt(camera.position, cameraLookRef.current, camera.up);
      camera.quaternion.setFromRotationMatrix(cameraLookAtMatrixRef.current);
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = THREE.MathUtils.lerp(returnStartFovRef.current, 43, returnProgress);
        camera.updateProjectionMatrix();
      }
      if (rawReturnProgress >= 1) {
        // Commit the equivalent, normalized end angle so the lobby branch
        // continues from this exact pose on the following frame.
        spinRef.current = returnEndSpinRef.current;
        setEntryPlanetSpin(spinRef.current);
        completeEntryPlanetMotion(motion.version);
      }
      camera.updateMatrixWorld();
      planetContentRef.current?.getWorldQuaternion(lobbyPlanetOrientation);
      return;
    }
    if (isGameplay) {
      wasGameplayRef.current = true;
      group.position.set(0, 0, 0);
      group.rotation.set(0, 0, 0);
      group.scale.setScalar(1);
      spinGroup.rotation.set(0, 0, 0);
      lobbyPlanetOrientation.identity();
      if (sweepLightRef.current) sweepLightRef.current.intensity = 0;
      return;
    }

    if (wasGameplayRef.current) {
      wasGameplayRef.current = false;
      landingPhysicsPreparedRef.current = false;
      presenceRef.current = currentScene === "PLANET_SELECT" || currentScene === "SESSION_SELECT" ? 1 : 0;
      motionFromRef.current = presenceRef.current;
      sideRef.current = screenWidth < 760 ? 0 : screenWidth < 1120 ? 350 : 420;
      camera.position.copy(cameraHomePositionRef.current);
      camera.up.set(0, 1, 0);
      cameraLookAtMatrixRef.current.lookAt(
        cameraHomePositionRef.current,
        cameraHomeLookRef.current,
        camera.up,
      );
      camera.quaternion.setFromRotationMatrix(cameraLookAtMatrixRef.current);
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = 43;
        camera.updateProjectionMatrix();
      }
      camera.updateMatrixWorld();
    }

    // Rotate throughout the lobby and selection views. Freeze only once the
    // landing flight starts so the planned surface target stays stationary.
    if (currentScene !== "PLANET" && getEntryPlanetMotion().target !== 2) {
      spinRef.current += delta * 0.14;
    }
    setEntryPlanetSpin(spinRef.current);
    const horizontalOffset = screenWidth < 760 ? 0 : screenWidth < 1120 ? 350 : 420;
    const targetX = horizontalOffset;
    sideRef.current = THREE.MathUtils.lerp(
      sideRef.current,
      targetX,
      1 - Math.pow(0.001, delta),
    );

    if (currentScene === 'PLANET_SELECT'
      && useEntryUiStore.getState().resourcesReady
      && !useSpawnStore.getState().landingCamera) {
      const landingCamera = prepareLandingCamera(rapierWorld);
      if (landingCamera) useSpawnStore.getState().setLandingCamera(landingCamera);
    }

    if (motion.version !== motionVersionRef.current) {
      motionVersionRef.current = motion.version;
      motionStartRef.current = now;
      motionFromRef.current = presenceRef.current;
      if (motion.target === 2) {
        planetContentRef.current?.updateWorldMatrix(true, false);
        if (planetContentRef.current) {
          landingFrameInverseRef.current.copy(planetContentRef.current.matrixWorld).invert();
          landingContentRotationRef.current.copy(planetContentRef.current.quaternion);
        }
        landingGroupPositionRef.current.copy(group.position);
        landingGroupRotationRef.current.copy(group.quaternion);
        landingGroupScaleRef.current.copy(group.scale);
        landingSpinRotationRef.current.copy(spinGroup.quaternion);
        group.updateWorldMatrix(true, false);
        group.getWorldPosition(landingCenterRef.current);
        landingStartRef.current.copy(camera.position);
        landingStartUpRef.current.copy(camera.up).normalize();
        if (planetContentRef.current) {
          const landingCamera = useSpawnStore.getState().landingCamera ?? prepareLandingCamera(rapierWorld);
          if (!landingCamera) return;
          const localCameraPosition = new THREE.Vector3(...landingCamera.position);
          const localLookAt = new THREE.Vector3(...landingCamera.lookAt);
          const localCameraUp = new THREE.Vector3(...landingCamera.up);
          const localLandingDirection = new THREE.Vector3(...useSpawnStore.getState().physicsAnchor);
          landingEndRef.current.copy(localCameraPosition).applyMatrix4(planetContentRef.current.matrixWorld);
          landingSurfaceRef.current.copy(localLookAt).applyMatrix4(planetContentRef.current.matrixWorld);
          landingNormalRef.current
            .copy(localLandingDirection)
            .transformDirection(planetContentRef.current.matrixWorld);
          landingEndUpRef.current
            .copy(localCameraUp)
            .transformDirection(planetContentRef.current.matrixWorld);
          landingUpRotationRef.current.setFromUnitVectors(
            landingStartUpRef.current, landingEndUpRef.current,
          );
          // Move the shared solar observer during descent, not after the scene
          // flag flips, so the lobby lighting already matches the landing site.
          const localPlayerPosition = useSpawnStore.getState().landingPosition;
          if (localPlayerPosition) usePlayerStatsStore.getState().setPosition(localPlayerPosition);
          if (!useSpawnStore.getState().landingCamera) useSpawnStore.getState().setLandingCamera(landingCamera);
        }
        landingStartDirectionRef.current
          .subVectors(landingStartRef.current, landingCenterRef.current)
          .normalize();
        landingEndDirectionRef.current
          .subVectors(landingEndRef.current, landingCenterRef.current)
          .normalize();
        landingOrbitRef.current.setFromUnitVectors(
          landingStartDirectionRef.current,
          landingEndDirectionRef.current,
        );
      }
    }
    const duration = motion.target === 3
      ? TRANSITION_MS.entryIntro
      : motion.target === 2
        ? TRANSITION_MS.planetLaunch
        : motion.target === 1
          ? TRANSITION_MS.enterToSelect
          : TRANSITION_MS.selectLeave;
    const motionProgress = easeInOut(clamp01((now - motionStartRef.current) / duration));
    const rawProgress = clamp01((now - motionStartRef.current) / duration);
    if (motion.target === 3) {
      // Keep the planet in its authored Entry position while the camera makes
      // one uninterrupted overview orbit around it.
      presenceRef.current = 0;
    } else {
      const targetPresence = motion.target === 0 ? 0 : 1;
      presenceRef.current = THREE.MathUtils.lerp(
        motionFromRef.current,
        targetPresence,
        motionProgress,
      );
    }
    const selectPresence = presenceRef.current;
    const introOverviewProgress = motion.target === 3
      ? easeInOut(clamp01(rawProgress / ENTRY_OVERVIEW_END))
      : 0;
    const introRotationProgress = motion.target === 3
      ? easeInOut(clamp01(rawProgress / ENTRY_ROTATION_END))
      : 0;
    const introRotation = introRotationProgress * Math.PI * 2;

    group.position.x = sideRef.current * (1 - selectPresence);
    group.position.y = THREE.MathUtils.lerp(-34, 0, selectPresence)
      + (motion.target === 3 || motion.target === 2 ? 0 : Math.sin(now * 0.00065) * 7);
    group.position.z = THREE.MathUtils.lerp(-45, 35, selectPresence);
    group.scale.setScalar(
      THREE.MathUtils.lerp(PLANET_SCALE, PLANET_SELECT_SCALE, selectPresence),
    );
    group.rotation.set(0.2, 0, -0.15);
    // 사전 렌더의 quaternion 복원으로 바뀐 Euler X·Z축도 함께 초기화
    spinGroup.rotation.set(0, spinRef.current + introRotation, 0);

    if (
      (currentScene === "ENTRY" || currentScene === "PLANET_SELECT")
      && selectedPlanetIndex === 0
      && !landingPhysicsPreparedRef.current
      && planetContentRef.current
    ) {
      group.updateWorldMatrix(true, false);
      const spawnStore = useSpawnStore.getState();
      if (spawnStore.landingDirection) {
        spawnStore.setPhysicsAnchor(spawnStore.landingDirection);
        landingPhysicsPreparedRef.current = true;
      }
    }

    if (motion.target === 2) {
      const travel = smootherStep(rawProgress);
      // Move the planet AND the flight camera through the same coordinate
      // change, reaching the game's identity transform before camera handoff.
      const frameProgress = smootherStep(clamp01((rawProgress - 0.15) / 0.85));
      group.position.copy(landingGroupPositionRef.current).multiplyScalar(1 - frameProgress);
      group.quaternion.copy(landingGroupRotationRef.current).slerp(IDENTITY_QUATERNION, frameProgress);
      group.scale.copy(landingGroupScaleRef.current).lerp(UNIT_PLANET_SCALE, frameProgress);
      spinGroup.quaternion.copy(landingSpinRotationRef.current).slerp(IDENTITY_QUATERNION, frameProgress);
      if (planetContentRef.current) {
        planetContentRef.current.quaternion.copy(landingContentRotationRef.current)
          .slerp(IDENTITY_QUATERNION, frameProgress);
        planetContentRef.current.updateWorldMatrix(true, false);
        landingFrameRemapRef.current.multiplyMatrices(
          planetContentRef.current.matrixWorld, landingFrameInverseRef.current,
        );
      }
      const startRadius = landingStartRef.current.distanceTo(landingCenterRef.current);
      const endRadius = landingEndRef.current.distanceTo(landingCenterRef.current);
      landingOrbitStepRef.current.identity().slerp(landingOrbitRef.current, travel);
      landingDirectionStepRef.current
        .copy(landingStartDirectionRef.current)
        .applyQuaternion(landingOrbitStepRef.current)
        .normalize();
      const orbitClearance = Math.sin(Math.PI * travel) * 150;
      const flightRadius = THREE.MathUtils.lerp(startRadius, endRadius, travel)
        + orbitClearance;
      camera.position
        .copy(landingDirectionStepRef.current)
        .multiplyScalar(flightRadius)
        .add(landingCenterRef.current);

      cameraLookRef.current
        .copy(landingCenterRef.current)
        .lerp(landingSurfaceRef.current, smootherStep(clamp01((rawProgress - 0.28) / 0.72)));
      landingUpStepRef.current.identity().slerp(landingUpRotationRef.current, travel);
      camera.up.copy(landingStartUpRef.current).applyQuaternion(landingUpStepRef.current);
      remapLandingView(camera, cameraLookRef.current, landingFrameRemapRef.current);
      cameraLookAtMatrixRef.current.lookAt(camera.position, cameraLookRef.current, camera.up);
      cameraTargetQuaternionRef.current.setFromRotationMatrix(cameraLookAtMatrixRef.current);
      camera.quaternion.copy(cameraTargetQuaternionRef.current);
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = THREE.MathUtils.lerp(43, 75, easeInOut(clamp01(rawProgress / 0.82)));
        camera.updateProjectionMatrix();
      }
      camera.updateMatrixWorld();
      if (rawProgress >= 1) completeEntryPlanetMotion(motion.version);
    }

    if (motion.target === 3) {
      const cameraPosition = cameraPositionRef.current;
      const cameraLook = cameraLookRef.current;
      const planetContent = planetContentRef.current;
      if (planetContent) {
        planetContent.updateWorldMatrix(true, false);
        const sweepProgress = introOverviewProgress;
        cameraLook.set(0, 0, 0);
        planetContent.localToWorld(cameraLook);
        overviewCameraOffsetRef.current.set(
          THREE.MathUtils.lerp(-ENTRY_OVERVIEW_SWEEP, ENTRY_OVERVIEW_SWEEP, sweepProgress),
          ENTRY_OVERVIEW_HEIGHT,
          ENTRY_OVERVIEW_DISTANCE,
        );
        cameraPosition.copy(cameraLook).add(overviewCameraOffsetRef.current);
        camera.up.set(0, 1, 0);
        camera.position.copy(cameraPosition);
        cameraLookAtMatrixRef.current.lookAt(cameraPosition, cameraLook, camera.up);
        cameraTargetQuaternionRef.current.setFromRotationMatrix(cameraLookAtMatrixRef.current);
        if (rawProgress > ENTRY_OVERVIEW_END) {
          const returnProgress = smootherStep(clamp01(
            (rawProgress - ENTRY_OVERVIEW_END) / (1 - ENTRY_OVERVIEW_END),
          ));
          camera.position.lerp(cameraHomePositionRef.current, returnProgress);
          // Move the focal point back to the authored Entry view as the camera
          // returns, so the planet settles into its original side placement.
          cameraLook.lerp(cameraHomeLookRef.current, returnProgress);
          cameraLookAtMatrixRef.current.lookAt(camera.position, cameraLook, camera.up);
          cameraTargetQuaternionRef.current.setFromRotationMatrix(cameraLookAtMatrixRef.current);
          camera.quaternion.copy(cameraTargetQuaternionRef.current);
        } else {
          camera.quaternion.copy(cameraTargetQuaternionRef.current);
        }
        camera.updateMatrixWorld();
      }
    }
    if (sweepLightRef.current) {
      const sweep = ((now - sweepStartRef.current) % 12000) / 12000;
      sweepLightRef.current.position.x = THREE.MathUtils.lerp(-820, 820, sweep);
      sweepLightRef.current.position.y = 470 + Math.sin(sweep * Math.PI) * 130;
      sweepLightRef.current.intensity = Math.pow(Math.sin(sweep * Math.PI), 5) * 1.8
        * (motion.target === 2 ? 1 - smootherStep(rawProgress) : 1);
    }
    planetContentRef.current?.getWorldQuaternion(lobbyPlanetOrientation);
  // Run after the gameplay follow-camera tick (-3), so return/landing camera
  // transitions are not overwritten later in the same frame.
  }, -2);

  return (
    <group
      ref={groupRef}
      name="landing-planet-placement"
      position={[420, -34, -45]}
      scale={PLANET_SCALE}
      dispose={null}
    >
      <pointLight
        ref={sweepLightRef}
        position={[-760, 380, 520]}
        color="#d9efff"
        intensity={0}
        distance={1500}
        decay={1.35}
      />
      <group ref={spinGroupRef} name="landing-planet-spin" rotation={[0, -0.4, 0]}>
        <group
          ref={planetContentRef}
          name="landing-planet-content"
          quaternion={isGameplay ? IDENTITY_QUATERNION : ENTRY_PLANET_CONTENT_ORIENTATION}
        >
          <group visible={selectedPlanetIndex === 0}>
          <SnowyPlanetWorldRenderer
            physics={false}
            snowShell
            waterDepthEffects
            icePlates
            culling={planetCullingActive}
            objectColliders={physicsPrepared}
          />
          {!isGameplay && <PlanetRevealVeil />}
          </group>
          <group visible={selectedPlanetIndex === 1}>
            {emberPrepared ? <EmberPlanetWorldRenderer culling={planetCullingActive} /> : <EmberLobbyPlanet visible />}
          </group>
        </group>
        <LockedLobbyPlanet
          theme="violet"
          visible={selectedPlanetIndex === 2}
        />
      </group>
    </group>
  );
}

const EMBER_LOBBY_WATER_PALETTE = { water: '#508b86', deepWater: '#254f61', foam: '#c3bea3' };

function EmberLobbyPlanet({ visible }: { visible: boolean }) {
  const chunks = useMemo(() => getEmberTerrainChunks(), []);
  return (
    <group name="planet-select-ember" visible={visible}>
      <EmberTerrainPreviewRenderer />
      <WaterRenderer physics={false} depthEffects animated={false} opacity={0.62} terrainChunks={chunks}
        palette={EMBER_LOBBY_WATER_PALETTE} />
      <EmberVegetation colliders={false} />
      <EmberGrass />
    </group>
  );
}

function LockedLobbyPlanet({
  theme,
  visible,
}: {
  theme: "violet";
  visible: boolean;
}) {
  return (
    <group name={`planet-select-${theme}`} visible={visible} rotation={[0.08, 0, -0.04]}>
      <mesh castShadow receiveShadow>
        <icosahedronGeometry args={[430, 5]} />
        <meshStandardMaterial
          color="#47326f"
          roughness={0.82}
          metalness={0.03}
        />
      </mesh>
      <mesh scale={1.018}>
        <icosahedronGeometry args={[430, 4]} />
        <meshStandardMaterial
          color="#eee6ff"
          transparent
          opacity={0.14}
          roughness={0.92}
          depthWrite={false}
        />
      </mesh>
      <mesh scale={1.075}>
        <icosahedronGeometry args={[430, 4]} />
        <meshBasicMaterial
          color="#bda9ff"
          transparent
          opacity={0.1}
          side={THREE.BackSide}
          depthWrite={false}
        />
      </mesh>
      <mesh rotation={[Math.PI / 2.08, 0.16, 0.12]}>
        <ringGeometry args={[507, 697, 128]} />
        <meshBasicMaterial
          color="#c8b8ff"
          transparent
          opacity={0.28}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

// 선택한 행성 미리보기만 준비해 선택 화면을 공개하고, 나머지 행성은 사용자가 넘길 때 준비한다.
// 공개된 화면에서 백그라운드 셰이더 준비로 프레임이 멈추지 않게 하기 위함이다.
function PreviewReadySignal() {
  const { active, total } = useProgress();
  const shaderStatus = useLoadingStore((state) => state.shaderStatus);
  const target = useEntryUiStore((state) => state.previewReady ? state.pendingPlanetIndex : state.selectedPlanetIndex);
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    if (active || shaderStatus !== 'complete' || target === null) return;
    let cancelled = false;
    const entryUi = useEntryUiStore.getState;
    const isPrepared = (index: number) => entryUi().preparedPreviews.includes(index);
    const renderer = gl as unknown as WebGPURenderer;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const preparationTarget = new THREE.RenderTarget(size.x, size.y);
    const prepare = async () => {
      // 프레임 지연으로 생성되는 눈 메시와 텍스처 요청 반영
      await yieldToLoadingTask();
      await yieldToLoadingTask();
      while (!cancelled && !arePlanetSelectPreviewMeshesReady(scene)) {
        await yieldToLoadingTask();
      }
      if (cancelled || useProgress.getState().active) return;
      if (!entryUi().previewReady) markLoading('preview-meshes-mounted');
      if (!isPrepared(target)) {
        await preparePlanetSelectVisuals(scene, camera, {
          render: (targetScene, targetCamera) => withPreparationOutput(renderer, preparationTarget,
            () => gl.render(targetScene, targetCamera)),
        }, prepareSceneView, () => cancelled, {
          firstIndex: target,
          isPrepared: (index) => index !== target || isPrepared(index),
          onPrepared: (index) => entryUi().markPreviewPrepared(index),
        });
      }
      if (cancelled || entryUi().previewReady || !isPrepared(entryUi().selectedPlanetIndex)) return;
      await yieldToLoadingTask();
      await yieldToLoadingTask();
      if (cancelled || useProgress.getState().active) return;
      markLoading('preview-gpu-ready');
      entryUi().setPreviewReady(true);
    };
    void enqueueGpuPreparation(gl, prepare, () => cancelled).catch((error: unknown) => console.error('행성 선택 화면 준비 실패', error))
      .finally(() => preparationTarget.dispose());
    return () => { cancelled = true; };
  }, [active, camera, gl, scene, shaderStatus, target, total]);
  return null;
}

function LobbyReadySignal({
  gameplayPrepared,
  gameplayActive,
  ember,
}: {
  gameplayPrepared: boolean;
  gameplayActive: boolean;
  ember: boolean;
}) {
  const { world: rapierWorld } = useRapier();
  const setResourcesReady = useEntryUiStore((state) => state.setResourcesReady);
  const objectCollidersReady = useObjectCollidersReady();
  const shaderStatus = useLoadingStore((state) => state.shaderStatus);
  const sceneProgress = useLoadingStore((state) => state.sceneProgress);
  const playerSpawnStatus = useLoadingStore((state) => state.playerSpawnStatus);
  const landingPlanId = useSpawnStore((state) => state.landingPlanId);
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    // The initial pass plans the spawn. The final pass must wait for the
    // preparation tracker to reveal procedural batches before compiling them.
    if (gameplayPrepared && (!objectCollidersReady || shaderStatus !== "complete" || sceneProgress < 100 || playerSpawnStatus !== 'ready')) {
      setResourcesReady(false);
      return;
    }

    let cancelled = false;
    const prepare = async () => {
      if (cancelled || !gameplayPrepared) return;
      while (!cancelled && (
        !isLandingPlayerPrepared(scene)
        || (!ember && scene.getObjectByName('snow-shell-meshes')?.userData.closeLodsPrepared !== true)
        || (!ember && scene.getObjectByName('ice-plate-colliders')?.userData.prepared !== true)
      )) {
        await yieldToLoadingTask();
      }
      if (cancelled) return;
      markLoading('landing-cpu-ready');
      if (!ember) await SnowDepthField.waitUntilPrepared();
      if (cancelled) return;
      markLoading('snow-depth-ready');
      if (gameplayActive) {
        // Direct restoration has no selection/landing plan. Prepare the live
        // player camera and shadows before allowing the loading screen to fade.
        await prepareLandingScene(scene, camera, gl, prepareSceneView);
        return;
      }
      const position = useSpawnStore.getState().landingPosition;
      if (!position) throw new Error('Landing position is missing during preparation');
      const landingView = prepareLandingCamera(rapierWorld);
      if (!landingView) throw new Error('Landing camera is not ready');
      useSpawnStore.getState().setLandingCamera(landingView);
      const gameplayCamera = useCameraStore.getState().basicCameraRef;
      if (!gameplayCamera) throw new Error('Gameplay camera is missing during preparation');
      const view = gameplayCamera.clone();
      view.up.fromArray(landingView.up);
      view.position.fromArray(landingView.position);
      view.lookAt(new THREE.Vector3(...landingView.lookAt));
      view.updateMatrixWorld();
      useLoadingStore.getState().setGpuPreparationCompleted(
        useLoadingStore.getState().gpuPreparationTotal, 'Landing view and shadows',
      );
      const targetView = <T,>(operation: () => T) => withCameraView(gameplayCamera, view,
        () => withGameplayBackground(scene, celestialVisualScene, operation));
      // 카메라 식별자가 shader 캐시 키에 포함되므로 실제 게임 카메라로 준비
      await targetView(() => withLandingSceneView(scene, () => prepareSceneInBatches(scene, gameplayCamera,
        () => targetView(() => withLandingSceneView(scene, () => compileSceneView(scene, gameplayCamera), false)),
        undefined, () => cancelled)));
      if (cancelled) return;
      markLoading('landing-shaders-compiled');
      await targetView(() => prepareSceneDepthView(scene, gameplayCamera));
      if (cancelled) return;
      await yieldToLoadingTask();
      await yieldToLoadingTask();
      if (cancelled) return;
      await targetView(() => prepareLandingScene(scene, gameplayCamera, gl, prepareSceneView));
    };
    void enqueueGpuPreparation(gl, prepare, () => cancelled).then(async () => {
      if (cancelled) return;
      await yieldToLoadingTask();
      await yieldToLoadingTask();
      if (cancelled || !gameplayPrepared) return;
      markLoading('landing-gpu-ready');
      setResourcesReady(true);
    }).catch((error: unknown) => console.error('착륙 화면 사전 준비 실패', error));

    return () => {
      cancelled = true;
    };
  }, [camera, ember, gameplayActive, gameplayPrepared, gl, landingPlanId, objectCollidersReady, playerSpawnStatus, rapierWorld, scene, sceneProgress, setResourcesReady, shaderStatus]);
  return null;
}

/** Freeze lobby shadows, then converge them to gameplay continuously during descent. */
function SharedShadowMapMode({ active }: { active: boolean }) {
  const gl = useThree((state) => state.gl);
  const shadowFrameRef = useRef(0);

  useFrame(() => {
    if (!active) return;

    // Update shadows only after landing, when planet occlusion culling is also
    // active. Rendering every uncullled object into the 2048px shadow map during
    // descent causes severe GPU stalls even though all assets are cached.
    shadowFrameRef.current += 1;
    const interval = 2;
    if (shadowFrameRef.current % interval === 0) gl.shadowMap.needsUpdate = true;
  }, -3.5);

  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    shadowFrameRef.current = 0;
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [active, gl]);
  return null;
}

function GameplayBackgroundPreparation() {
  const { scene, get } = useThree();
  const register = useGpuPreparationRegistration();
  useLayoutEffect(() => {
    let cancelled = false;
    const unregister = register?.({
      label: 'Gameplay sky and clouds', meshes: [], reveal: () => undefined,
      prepare: async () => {
        const camera = get().camera;
        const view = <T,>(operation: () => T) => withGameplayBackground(scene, celestialVisualScene, operation);
        // 입장 직후 생성되던 구름·천체 GPU 프로그램을 숨겨진 상태에서 분산 준비
        await view(() => prepareSceneInBatches(scene, camera,
          () => view(() => compileSceneView(scene, camera)),
          () => view(() => prepareSceneView(scene, camera)),
          () => cancelled, isGameplayBackgroundObject));
      },
    });
    return () => { cancelled = true; unregister?.(); };
  }, [get, register, scene]);
  return null;
}

function Scene() {
  const currentScene = useSceneStore((state) => state.currentScene);
  const isGameplay = currentScene === "PLANET" || currentScene === "EMBER_PLANET";
  const resourcesReady = useEntryUiStore((state) => state.resourcesReady);
  const allPreviewsPrepared = useEntryUiStore((state) => state.preparedPreviews.length === PLANET_SELECT_PREVIEW_VARIANTS.length);
  const lobbyPhase = useEntryUiStore((state) => state.phase);
  const hasPreparedResources = useEntryUiStore((state) => state.hasPreparedResources);
  const debugCamera = useLevaRuntimeStore((state) => state.debugCamera);
  const developmentMode = useDevelopmentMode();
  const useDebugCamera = debugCamera && developmentMode;
  const landingCamera = useSpawnStore((state) => state.landingCamera);
  const landingPosition = useSpawnStore((state) => state.landingPosition);
  const landingPlanId = useSpawnStore((state) => state.landingPlanId);
  const selectedPlanetIndex = useEntryUiStore(state => state.selectedPlanetIndex);
  const isEmber = currentScene === 'EMBER_PLANET' || (!isGameplay && selectedPlanetIndex === 1);
  const gameplayPrepared = isGameplay || landingPosition !== null;
  const emberPrepared = isEmber && gameplayPrepared;
  // Entry 복귀 시 게임 트리 제거·재생성에 따른 동기 처리 지연 방지
  const keepGameplayMounted = gameplayPrepared || hasPreparedResources;

  useEffect(() => {
    if (!isGameplay || !resourcesReady) return;
    // Both the landing camera and the pre-created player have copied the same
    // plan by this point. Clear it only now, never during prewarm.
    useSpawnStore.getState().consumeLandingDirection();
    useSpawnStore.getState().consumeLandingPosition();
    if (landingCamera) {
      beginBasicCameraHandoff(LANDING_HANDOFF_MS, useCameraStore.getState().basicCameraRef);
      useLoadingStore.getState().setTransitionComplete(true);
    }
    const landingCompleteTimer = window.setTimeout(() => {
      useEntryUiStore.getState().setPhase("idle");
    }, LANDING_HANDOFF_MS);
    return () => window.clearTimeout(landingCompleteTimer);
  }, [isGameplay, landingCamera, resourcesReady]);
  return (
    <>
      <SnowAtmosphere lobby={!isGameplay} landingTransition />
      <SharedShadowMapMode active={isGameplay && lobbyPhase === "idle"} />
      <LobbyTimeSky active={!isGameplay} />
      <directionalLight
        name="planet-select-camera-fill"
        visible={currentScene === "PLANET_SELECT"}
        position={[320, 280, 1200]}
        color="#fff0dc"
        intensity={2.2}
      />
      {isGameplay && <TimeSystem sharedLights />}
      <pointLight name="resident-player-night-light" position={[0, 3, 0]} color="#aebcff" intensity={0} distance={36} decay={2} />
      <CSMProvider
        shadowsActive={isGameplay && lobbyPhase === 'idle'}
        lightIntensity={2.1}
        lightColor={TIME_LIGHT_COLORS.day}
        getLightState={isGameplay ? getTimeLightState : getLobbySunLightState}
      />
      <AudioManager />
      {import.meta.env.DEV && <LandingPerformanceTracker />}
      <Suspense fallback={null}>
        <Environment files={LOBBY_SKYBOX_FILES} />
      </Suspense>
      <group name="lobby-background" visible={!isGameplay}>
        <Stars />
        <CloudField radius={4200} opacity={0.74} cameraCentered />
      </group>
      {keepGameplayMounted && <>
        <CelestialVisuals active={isGameplay} />
        <group name="gameplay-background" visible={isGameplay}>
          <CloudField radius={planetSettings.radius + 680} opacity={0.23} />
        </group>
        <GameplayBackgroundPreparation />
      </>}
      {/* 눈 깊이는 입장 요청 이후 준비하고 재입장용 기존 자원은 유지 */}
      {!isEmber && keepGameplayMounted && <SnowSurfaceProvider />}
      {!isEmber && gameplayPrepared && <SnowyPlanetTerrainPhysics
        physicsAnchor={useSpawnStore.getState().physicsAnchor}
      />}
      {!isEmber && gameplayPrepared && <SnowyPlanetIcePhysics />}
      <GamePlanetMiniature physicsPrepared={!isEmber && gameplayPrepared} emberPrepared={emberPrepared} />
      {!isEmber && <LowPolyWeather active={isGameplay} prepareParticles={keepGameplayMounted} />}
      {!isGameplay && <CameraSound soundName="frozen" volume={0.12} loop />}
      {/* 착륙 준비·게임 중에는 GPU를 양보하도록 미리보기 준비를 멈춘다 */}
      {!allPreviewsPrepared && !isGameplay && landingPosition === null && <PreviewReadySignal />}
      {gameplayPrepared && (!isGameplay || !resourcesReady) && (
        <LobbyReadySignal
          gameplayPrepared={gameplayPrepared}
          gameplayActive={isGameplay}
          ember={isEmber}
        />
      )}
      {keepGameplayMounted && (
        <>
          <BasicCameraRenderer
            makeDefault={isGameplay && !useDebugCamera}
            inputEnabled={isGameplay && !useDebugCamera}
            far={20000}
            initialPosition={landingCamera?.position}
            initialLookAt={landingCamera?.lookAt}
            initialUp={landingCamera?.up}
          />
          {isGameplay && useDebugCamera && (
            <DebugCameraRenderer active far={20000} />
          )}
          {isGameplay && useDebugCamera && <SunPositionGizmo />}
          {isEmber ? <EmberPlanetGameplaySystems key={`ember-${landingPlanId}`} active={isGameplay} renderPlanet={false} renderBackground={false} /> : <SnowPlanetGameplaySystems
            key={landingPlanId}
            active={isGameplay}
            renderPlanet={false}
            renderBackground={false}
            renderWeather={false}
          />}
        </>
      )}
    </>
  );
}

function LoadingPlanetPlaceholder() {
  return (
    <>
      <hemisphereLight args={["#ffffff", "#6687af", 1.6]} />
      <directionalLight position={[900, 1050, 1250]} intensity={1.9} color="#f7fbff" />
      <group
        position={[420, -34, -45]}
        scale={PLANET_SCALE}
        rotation={[0.2, 0, -0.15]}
      >
        <mesh>
          <icosahedronGeometry args={[430, 5]} />
          <meshStandardMaterial color="#dfeefa" roughness={0.92} metalness={0} />
        </mesh>
        <mesh scale={1.1}>
          <icosahedronGeometry args={[430, 4]} />
          <meshBasicMaterial
            color="#a8d9ff"
            transparent
            opacity={0.07}
            side={THREE.BackSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </group>
    </>
  );
}

function PlanetBackground() {
  const currentScene = useSceneStore((state) => state.currentScene);
  const selectedPlanetIndex = useEntryUiStore(state => state.selectedPlanetIndex);
  useLayoutEffect(() => {
    syncEntryPlanetMotionForScene(currentScene);
  }, [currentScene]);
  useLayoutEffect(() => {
    useLoadingStore.getState().beginLoadingSession();
    useEntryUiStore.getState().resetResources();
    return () => {
      useEntryUiStore.getState().resetResources();
      useSpawnStore.getState().clearLandingPlan();
    };
  }, []);
  const isGameplay = currentScene === "PLANET" || currentScene === "EMBER_PLANET";
  const resourcesReady = useEntryUiStore((state) => state.resourcesReady);
  const lobbyPhase = useEntryUiStore((state) => state.phase);
  const physicsActive = isGameplay || (resourcesReady && lobbyPhase === 'launching');
  const landingPosition = useSpawnStore((state) => state.landingPosition);
  const depthOfFieldActive = isGameplay && lobbyPhase === "idle";
  return (
    <KeyboardControls map={keyboardControlMap}>
      <Canvas
      // 초기화 중 씬을 떠나도 이벤트 연결 대상이 사라지지 않도록 앱 루트 사용
      eventSource={document.getElementById("root") ?? document.body}
      events={(state) => ({
        ...createPointerEvents(state),
        compute: (event, currentState) => {
          // 레터박스 위치를 반영한 포인터 좌표 보정
          const bounds = currentState.gl.domElement.getBoundingClientRect();
          currentState.pointer.set(
            ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
            -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
          );
          currentState.raycaster.setFromCamera(currentState.pointer, currentState.camera);
        },
      })}
      shadows
      frameloop="always"
      dpr={1}
      camera={{ position: LOBBY_CAMERA_POSITION, fov: 43, near: 1, far: 20000 }}
      gl={createWebGPURenderer}
      style={{
        position: "fixed",
        inset: 0,
        width: "100%",
        height: "100%",
        background: "#78b9f2",
        pointerEvents: isGameplay ? "auto" : "none",
        // Keep pinch/double-tap zoom and pull-to-refresh from hijacking gameplay touches.
        touchAction: isGameplay ? "none" : undefined,
        zIndex: 0,
      }}
      onCreated={({ gl }) => {
        markLoading('canvas-created');
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.04;
      }}
    >
      <color attach="background" args={["#78b9f2"]} />
      <RuntimeSceneMonitor />
      <Suspense fallback={<LoadingPlanetPlaceholder />}>
        <PlanetGeometryBoundary>
          <GpuPreparationProvider>
            <GraphicsRuntimeBridge>
              <PostProcessingManager celestialEffectsActive={isGameplay || landingPosition !== null} prepareGameplayEffects={isGameplay || landingPosition !== null} depthOfFieldActive={depthOfFieldActive} gameplayEffectsActive={depthOfFieldActive} antialias />
              <PhysicsWrapper inactive={!physicsActive}>
                <ObjectColliderStreaming gameplayScene={currentScene === "EMBER_PLANET" || (!isGameplay && selectedPlanetIndex === 1) ? "EMBER_PLANET" : "PLANET"}>
                  <Scene />
                </ObjectColliderStreaming>
                <ScenePreparationTracker />
                <ShaderCompileTracker waitForGameplay={isGameplay || landingPosition !== null} />
              </PhysicsWrapper>
            </GraphicsRuntimeBridge>
          </GpuPreparationProvider>
        </PlanetGeometryBoundary>
      </Suspense>
      </Canvas>
    </KeyboardControls>
  );
}

function RuntimeSceneMonitor() {
  const active = useLevaRuntimeStore((state) => state.sceneMonitor);
  const developmentMode = useDevelopmentMode();
  const visible = active && developmentMode;
  return visible ? <SceneMonitor /> : null;
}

// 행성 선택·게임 사이에서 상주 Canvas를 공유하고 부모의 불필요한 재조정 방지
export default memo(PlanetBackground);

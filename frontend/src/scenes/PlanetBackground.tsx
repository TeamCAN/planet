import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { memo, Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { createWebGPURenderer } from "@/features/graphic/renderer/createWebGPURenderer";
import GraphicsRuntimeBridge from "@/features/graphic/settings/GraphicsRuntimeBridge";
import PlanetGeometryBoundary from "@/features/planet/PlanetGeometryBoundary";
import { TRANSITION_MS, useEntryUiStore } from "@/scenes/stores/useEntryUiStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import EntryMiniaturePlanet from "@/scenes/entry/EntryMiniaturePlanet";
import { ENTRY_PLANET_CONTENT_ORIENTATION } from "@/scenes/entry/entryPlanetOrientation";
import {
  getEntryPlanetMotion,
  getEntryPlanetSpin,
  setEntryPlanetSpin,
} from "@/scenes/entry/entryPlanetTransitionState";
import { CameraSound } from "@/features/audio/CameraSound";

const PLANET_SCALE = 0.54;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const easeInOut = (value: number) => value * value * (3 - 2 * value);
const smootherStep = (value: number) => value * value * value
  * (value * (value * 6 - 15) + 10);
const ENTRY_OVERVIEW_SWEEP = 270;
const ENTRY_OVERVIEW_HEIGHT = 310;
const ENTRY_OVERVIEW_DISTANCE = 720;
const ENTRY_OVERVIEW_END = 0.61;
const ENTRY_ROTATION_END = 0.82;

function seeded(seed: number) {
  const value = Math.sin(seed * 17.17) * 43758.5453;
  return value - Math.floor(value);
}

function Stars() {
  const farRef = useRef<THREE.Points>(null);
  const nearRef = useRef<THREE.Points>(null);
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
  });

  return (
    <group name="layered-stars">
      <points ref={farRef} geometry={geometries.far}>
        <pointsMaterial color="#e7f1ff" size={5.2} sizeAttenuation transparent opacity={0.36} />
      </points>
      <points ref={nearRef} geometry={geometries.near}>
        <pointsMaterial color="#ffffff" size={8.5} sizeAttenuation transparent opacity={0.52} />
      </points>
    </group>
  );
}

type CloudProps = {
  readonly position: [number, number, number];
  readonly scale: number;
};

function Cloud({ position, scale }: CloudProps) {
  const cloudRef = useRef<THREE.Group>(null);
  const phase = useMemo(() => position[0] * 0.003 + position[1] * 0.007, [position]);

  useFrame(({ clock }) => {
    if (!cloudRef.current) return;
    cloudRef.current.position.y = position[1] + Math.sin(clock.elapsedTime * 0.22 + phase) * 7;
  });

  return (
    <group ref={cloudRef} position={position} scale={scale}>
      {[
        [-58, -5, 0, 48],
        [-20, 10, 4, 62],
        [28, 4, 0, 54],
        [64, -8, -3, 39],
        [5, -18, 8, 53],
      ].map(([x, y, z, radius], index) => (
        <mesh key={index} position={[x, y, z]} castShadow receiveShadow>
          <icosahedronGeometry args={[radius, 3]} />
          <meshStandardMaterial
            color="#f8fbff"
            roughness={0.94}
            metalness={0}
          />
        </mesh>
      ))}
    </group>
  );
}

function PlanetClouds() {
  const orbitRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (!orbitRef.current) return;
    orbitRef.current.rotation.y += delta * 0.028;
  });

  return (
    <group ref={orbitRef} name="miniature-planet-clouds" rotation={[0.08, 0, -0.04]}>
      <Cloud position={[-250, 610, 130]} scale={0.44} />
      <Cloud position={[360, 475, 250]} scale={0.35} />
      <Cloud position={[-470, 175, 390]} scale={0.29} />
      <Cloud position={[430, -120, 350]} scale={0.24} />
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

function GamePlanetMiniature() {
  const screenWidth = useThree((state) => state.size.width);
  const camera = useThree((state) => state.camera);
  const groupRef = useRef<THREE.Group>(null);
  const spinGroupRef = useRef<THREE.Group>(null);
  const planetContentRef = useRef<THREE.Group>(null);
  const sweepLightRef = useRef<THREE.PointLight>(null);
  const selectedPlanetIndex = useEntryUiStore((state) => state.selectedPlanetIndex);
  const spinRef = useRef(getEntryPlanetSpin());
  const sideRef = useRef(585);
  const initialPresence = useSceneStore.getState().currentScene === "PLANET_SELECT" ? 1 : 0;
  const presenceRef = useRef(initialPresence);
  const motionVersionRef = useRef(getEntryPlanetMotion().version);
  const motionStartRef = useRef(0);
  const motionFromRef = useRef(initialPresence);
  const sweepStartRef = useRef<number | null>(null);
  const cameraHomePositionRef = useRef(camera.position.clone());
  const cameraHomeLookRef = useRef(
    new THREE.Vector3(0, 0, -1)
      .applyQuaternion(camera.quaternion)
      .multiplyScalar(1000)
      .add(camera.position),
  );
  const cameraPositionRef = useRef(new THREE.Vector3());
  const cameraLookRef = useRef(new THREE.Vector3());
  const overviewCameraOffsetRef = useRef(new THREE.Vector3());
  const cameraLookAtMatrixRef = useRef(new THREE.Matrix4());
  const cameraTargetQuaternionRef = useRef(new THREE.Quaternion());

  useFrame((_, delta) => {
    const group = groupRef.current;
    const spinGroup = spinGroupRef.current;
    if (!group || !spinGroup) return;
    const now = performance.now();
    const authTab = useEntryUiStore.getState().authTab;
    sweepStartRef.current ??= now;

    spinRef.current += delta * 0.14;
    setEntryPlanetSpin(spinRef.current);
    const horizontalOffset = screenWidth < 760 ? 0 : screenWidth < 1120 ? 430 : 585;
    const targetX = authTab === "signup" ? -horizontalOffset : horizontalOffset;
    sideRef.current = THREE.MathUtils.lerp(
      sideRef.current,
      targetX,
      1 - Math.pow(0.001, delta),
    );

    const motion = getEntryPlanetMotion();
    if (motion.version !== motionVersionRef.current) {
      motionVersionRef.current = motion.version;
      motionStartRef.current = now;
      motionFromRef.current = presenceRef.current;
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
    const launchProgress = motion.target === 2 ? motionProgress : 0;
    const launchAcceleration = launchProgress * launchProgress;
    const introOverviewProgress = motion.target === 3
      ? easeInOut(clamp01(rawProgress / ENTRY_OVERVIEW_END))
      : 0;
    const introRotationProgress = motion.target === 3
      ? easeInOut(clamp01(rawProgress / ENTRY_ROTATION_END))
      : 0;
    const introRotation = introRotationProgress * Math.PI * 2;

    group.position.x = sideRef.current * (1 - selectPresence);
    group.position.y = THREE.MathUtils.lerp(-34, 0, selectPresence)
      + launchAcceleration * 34
      + (motion.target === 3 ? 0 : Math.sin(now * 0.00065) * 7);
    group.position.z = THREE.MathUtils.lerp(-45, 35, selectPresence)
      + launchAcceleration * 910;
    group.scale.setScalar(
      THREE.MathUtils.lerp(PLANET_SCALE, 0.74, selectPresence)
        * THREE.MathUtils.lerp(1, 1.12, launchProgress),
    );
    group.rotation.set(0.2, 0, -0.15);
    spinGroup.rotation.y = spinRef.current
      + launchAcceleration * 0.68
      + introRotation
      + (authTab === "signup" ? Math.PI : 0);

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
      sweepLightRef.current.intensity = Math.pow(Math.sin(sweep * Math.PI), 5) * 1.8;
    }
  }, -3);

  return (
    <group
      ref={groupRef}
      position={[585, -34, -45]}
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
      <group ref={spinGroupRef} rotation={[0, -0.4, 0]}>
        <group
          ref={planetContentRef}
          quaternion={ENTRY_PLANET_CONTENT_ORIENTATION}
          visible={selectedPlanetIndex === 0}
        >
          <EntryMiniaturePlanet />
        </group>
        <LockedLobbyPlanet
          theme="ember"
          visible={selectedPlanetIndex === 1}
        />
        <LockedLobbyPlanet
          theme="violet"
          visible={selectedPlanetIndex === 2}
        />
      </group>
      <PlanetRevealVeil />
      <group visible={selectedPlanetIndex === 0}>
        <PlanetClouds />
      </group>
    </group>
  );
}

function LockedLobbyPlanet({
  theme,
  visible,
}: {
  theme: "ember" | "violet";
  visible: boolean;
}) {
  const ember = theme === "ember";
  return (
    <group visible={visible} rotation={[0.08, 0, -0.04]}>
      <mesh castShadow receiveShadow>
        <icosahedronGeometry args={[430, 5]} />
        <meshStandardMaterial
          color={ember ? "#8f3923" : "#47326f"}
          roughness={0.82}
          metalness={0.03}
        />
      </mesh>
      <mesh scale={1.018}>
        <icosahedronGeometry args={[430, 4]} />
        <meshStandardMaterial
          color={ember ? "#ffe1bf" : "#eee6ff"}
          transparent
          opacity={0.14}
          roughness={0.92}
          depthWrite={false}
        />
      </mesh>
      <mesh scale={1.075}>
        <icosahedronGeometry args={[430, 4]} />
        <meshBasicMaterial
          color={ember ? "#ff9b4c" : "#bda9ff"}
          transparent
          opacity={0.1}
          side={THREE.BackSide}
          depthWrite={false}
        />
      </mesh>
      <mesh rotation={[Math.PI / 2.08, 0.16, 0.12]}>
        <ringGeometry args={[507, 697, 128]} />
        <meshBasicMaterial
          color={ember ? "#ffd59a" : "#c8b8ff"}
          transparent
          opacity={ember ? 0.2 : 0.28}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

function LobbyReadySignal() {
  const setResourcesReady = useEntryUiStore((state) => state.setResourcesReady);
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    let cancelled = false;
    let secondFrame = 0;
    let firstFrame = 0;

    void gl.compileAsync(scene, camera).catch(() => undefined).then(() => {
      if (cancelled) return;
      firstFrame = window.requestAnimationFrame(() => {
        secondFrame = window.requestAnimationFrame(() => setResourcesReady(true));
      });
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, [camera, gl, scene, setResourcesReady]);
  return null;
}

function Scene() {
  return (
    <>
      <fog attach="fog" args={["#6faee8", 3100, 9200]} />
      <hemisphereLight args={["#fff5e8", "#53669a", 1.78]} />
      <directionalLight
        position={[900, 1050, 1250]}
        intensity={2.48}
        color="#fff0cf"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.00035}
        shadow-camera-left={-1400}
        shadow-camera-right={1400}
        shadow-camera-top={1400}
        shadow-camera-bottom={-1400}
        shadow-camera-near={100}
        shadow-camera-far={4200}
      />
      <directionalLight
        position={[-1200, 420, 980]}
        intensity={0.86}
        color="#74baff"
      />
      <directionalLight
        position={[280, -900, -720]}
        intensity={0.43}
        color="#b39bea"
      />
      <pointLight position={[-850, -480, 680]} intensity={0.72} color="#4fd4df" />
      <Stars />
      <GamePlanetMiniature />
      <CameraSound soundName="wind" volume={0.12} loop />
      <LobbyReadySignal />
    </>
  );
}

function LoadingPlanetPlaceholder() {
  return (
    <>
      <hemisphereLight args={["#ffffff", "#6687af", 1.6]} />
      <directionalLight position={[900, 1050, 1250]} intensity={1.9} color="#f7fbff" />
      <group
        position={[585, -34, -45]}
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
  return (
    <Canvas
      shadows
      frameloop="always"
      dpr={1}
      camera={{ position: [0, 130, 1560], fov: 43, near: 1, far: 20000 }}
      gl={createWebGPURenderer}
      style={{
        position: "fixed",
        inset: 0,
        width: "100vw",
        height: "100vh",
        background: "#78b9f2",
        pointerEvents: "none",
        zIndex: 0,
      }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.04;
      }}
    >
      <color attach="background" args={["#78b9f2"]} />
      <Suspense fallback={<LoadingPlanetPlaceholder />}>
        <PlanetGeometryBoundary>
          <GraphicsRuntimeBridge scope="menu">
            <Scene />
          </GraphicsRuntimeBridge>
        </PlanetGeometryBoundary>
      </Suspense>
    </Canvas>
  );
}

// The lobby Canvas has no scene-dependent props. Keep App's ENTRY ↔
// PLANET_SELECT update from reconciling the complete R3F planet tree.
export default memo(PlanetBackground);

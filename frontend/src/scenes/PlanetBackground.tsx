import { Canvas, useFrame } from "@react-three/fiber";
import GraphicsRuntimeBridge from '@/features/graphic/settings/GraphicsRuntimeBridge';
import { createWebGPURenderer } from "@/features/graphic/renderer/createWebGPURenderer";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { snowGlobePalette } from "@/features/graphic/visualPalette";
import Geometry from "@/features/planet/Geometry";
import PlanetGeometryBoundary from "@/features/planet/PlanetGeometryBoundary";
import { planetSettings } from "@/features/planet/constants";
import SnowyPlanetWorldRenderer from '@/features/planet/snow/rendering/SnowyPlanetWorldRenderer';
import { useEntryUiStore, TRANSITION_MS } from "@/scenes/stores/useEntryUiStore";

/**
 * Entry zoom intensity for the main planet.
 * Sized just enough to fill the screen so the planet doesn't disappear
 * as the camera (z=1720) moves toward it. (camera still stays outside the planet after zooming)
 */
const LAUNCH_GROW = 1.7;
const LAUNCH_DIST = 300;
/** Starting zoom (0-1) handed off from the select-scene planet when arriving via Back */
const ARRIVE_HANDOFF = 0.42;
const easeIn = (t: number) => t * t * t; // starts slow, then accelerates as if being pulled in
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3); // enters fast, then settles smoothly
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

type PlanetBodyConfig = {
  position: [number, number, number];
  scale: number;
  terrainTint: string;
  waterColor: string;
  cloudColor: string;
  atmosphereColor: string;
  rotationSpeed: number;
  tilt?: [number, number, number];
  ring?: boolean;
  /** Whether to smoothly flip left/right (180° rotation) in sync with the login/signup tab switch */
  reactToTab?: boolean;
  /** Whether to swipe left/right to the opposite side on tab switch (for background planets) */
  swipeOnTab?: boolean;
  useSnowyRenderer?: boolean;
};

function Stars() {
  const geometry = useMemo(() => {
    const count = 2800;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    for (let i = 0; i < count; i += 1) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const radius = 6800 + Math.random() * 9200;
      const color = new THREE.Color().setHSL(0.56 + Math.random() * 0.12, 0.32, 0.72 + Math.random() * 0.2);

      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = radius * Math.cos(phi);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    const points = new THREE.BufferGeometry();
    points.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    points.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return points;
  }, []);

  return (
    <points geometry={geometry}>
      <pointsMaterial size={3.8} sizeAttenuation vertexColors transparent opacity={0.84} />
    </points>
  );
}

/* ── Subtle twinkling stars (foreground accent) ── */
function TwinkleStars() {
  const materialRef = useRef<THREE.PointsMaterial>(null);

  const geometry = useMemo(() => {
    const count = 160;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    for (let i = 0; i < count; i += 1) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const radius = 4200 + Math.random() * 4200;
      const color = new THREE.Color().setHSL(0.58 + Math.random() * 0.08, 0.18, 0.86 + Math.random() * 0.12);

      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = radius * Math.cos(phi);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    const points = new THREE.BufferGeometry();
    points.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    points.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return points;
  }, []);

  useFrame((state) => {
    if (materialRef.current) {
      // gentle, slow breathing so it never flickers harshly
      materialRef.current.opacity = 0.6 + Math.sin(state.clock.elapsedTime * 0.6) * 0.18;
    }
  });

  return (
    <points geometry={geometry}>
      <pointsMaterial
        ref={materialRef}
        size={6.5}
        sizeAttenuation
        vertexColors
        transparent
        opacity={0.7}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

/* ── Falling meteors / shooting stars ── */
type Meteor = {
  head: THREE.Vector3;
  dir: THREE.Vector3;
  speed: number;
  length: number;
  timer: number; // countdown before next appearance
  active: boolean;
};

function Meteors({ count = 7 }: { count?: number }) {
  const tailRef = useRef<THREE.LineSegments>(null);
  const headRef = useRef<THREE.Points>(null);

  const spawn = (m: Meteor) => {
    m.head.set(
      -3800 + Math.random() * 7600,
      1800 + Math.random() * 2200,
      -2800 + Math.random() * 2400,
    );
    m.dir
      .set((Math.random() - 0.5) * 0.9, -1, (Math.random() - 0.5) * 0.35)
      .normalize();
    m.speed = 2200 + Math.random() * 2600;
    m.length = 240 + Math.random() * 420;
    m.active = true;
  };

  const meteors = useMemo<Meteor[]>(() => {
    return Array.from({ length: count }, () => {
      const m: Meteor = {
        head: new THREE.Vector3(),
        dir: new THREE.Vector3(),
        speed: 0,
        length: 0,
        timer: Math.random() * 6,
        active: false,
      };
      return m;
    });
  }, [count]);

  const { tailGeo, headGeo } = useMemo(() => {
    const tail = new THREE.BufferGeometry();
    tail.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 2 * 3), 3));
    tail.setAttribute("color", new THREE.BufferAttribute(new Float32Array(count * 2 * 3), 3));

    const head = new THREE.BufferGeometry();
    head.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    head.setAttribute("color", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    return { tailGeo: tail, headGeo: head };
  }, [count]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const tailPos = tailGeo.getAttribute("position") as THREE.BufferAttribute;
    const tailCol = tailGeo.getAttribute("color") as THREE.BufferAttribute;
    const headPos = headGeo.getAttribute("position") as THREE.BufferAttribute;
    const headCol = headGeo.getAttribute("color") as THREE.BufferAttribute;

    for (let i = 0; i < meteors.length; i += 1) {
      const m = meteors[i];

      if (!m.active) {
        m.timer -= delta;
        if (m.timer <= 0) {
          spawn(m);
        }
        // keep hidden (additive black = invisible)
        tailPos.setXYZ(i * 2, 0, 0, 0);
        tailPos.setXYZ(i * 2 + 1, 0, 0, 0);
        tailCol.setXYZ(i * 2, 0, 0, 0);
        tailCol.setXYZ(i * 2 + 1, 0, 0, 0);
        headPos.setXYZ(i, 0, 0, 0);
        headCol.setXYZ(i, 0, 0, 0);
        continue;
      }

      m.head.addScaledVector(m.dir, m.speed * delta);

      if (m.head.y < -2200) {
        m.active = false;
        m.timer = 1.5 + Math.random() * 5.5;
        continue;
      }

      const tailEnd = m.head.clone().addScaledVector(m.dir, -m.length);

      // head vertex (bright), tail vertex (fades to black via additive blending)
      tailPos.setXYZ(i * 2, m.head.x, m.head.y, m.head.z);
      tailPos.setXYZ(i * 2 + 1, tailEnd.x, tailEnd.y, tailEnd.z);
      tailCol.setXYZ(i * 2, 0.85, 0.93, 1.0);
      tailCol.setXYZ(i * 2 + 1, 0, 0, 0);

      headPos.setXYZ(i, m.head.x, m.head.y, m.head.z);
      headCol.setXYZ(i, 1.0, 1.0, 1.0);
    }

    tailPos.needsUpdate = true;
    tailCol.needsUpdate = true;
    headPos.needsUpdate = true;
    headCol.needsUpdate = true;

    if (tailRef.current) tailRef.current.geometry = tailGeo;
    if (headRef.current) headRef.current.geometry = headGeo;
  });

  return (
    <>
      <lineSegments ref={tailRef} geometry={tailGeo}>
        <lineBasicMaterial
          vertexColors
          transparent
          opacity={0.9}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </lineSegments>
      <points ref={headRef} geometry={headGeo}>
        <pointsMaterial
          size={9}
          sizeAttenuation
          vertexColors
          transparent
          opacity={0.95}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </>
  );
}

function NebulaDust() {
  const geometry = useMemo(() => {
    const count = 360;
    const positions = new Float32Array(count * 3);

    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = -3900 + Math.random() * 7800;
      positions[i * 3 + 1] = -1900 + Math.random() * 3800;
      positions[i * 3 + 2] = -5000 - Math.random() * 2600;
    }

    const points = new THREE.BufferGeometry();
    points.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return points;
  }, []);

  return (
    <points geometry={geometry}>
      <pointsMaterial color="#5a76ff" size={30} sizeAttenuation transparent opacity={0.035} depthWrite={false} />
    </points>
  );
}

function PlanetBody({ config }: { config: PlanetBodyConfig }) {
  const groupRef = useRef<THREE.Group>(null);
  const cloudRef = useRef<THREE.Mesh>(null);
  const geometry = useMemo(() => new Geometry(), []);
  const tilt = config.tilt ?? [-0.1, 0, -0.05];

  const authTab = useEntryUiStore((state) => state.authTab);
  const transition = useEntryUiStore((state) => state.transition);
  const transitionStart = useEntryUiStore((state) => state.transitionStart);
  const spinRef = useRef(0);
  const flipRef = useRef(0);
  const baseX = config.position[0];
  const baseZ = config.position[2];
  const swipeRef = useRef(baseX);

  // Compute the main planet's transition transform (scale / z / x-mix / spin acceleration).
  const computeTransform = () => {
    const idle = { scale: config.scale, z: baseZ, xMix: 1, spin: 0 };
    if (!config.reactToTab) return idle;
    const now = performance.now();

    if (transition === "enterToSelect") {
      // Entering from Entry: accelerate zoom toward the camera to fill the screen (leads into PlanetSelect).
      const t = clamp01((now - transitionStart) / TRANSITION_MS.enterToSelect);
      const z = easeIn(t);
      return {
        scale: config.scale * (1 + z * LAUNCH_GROW),
        z: baseZ + z * LAUNCH_DIST,
        xMix: 1 - z,
        spin: z,
      };
    }
    if (transition === "selectToEnter") {
      // Arriving via Back: pick up the large planet receding from the select scene and converge it to the background position.
      // Since the background Canvas stays mounted in App (never unmounts), this runs off the moment
      // PlanetSelect disappears and Entry is revealed (transition start + selectLeave), not the mount time.
      const revealStart = transitionStart + TRANSITION_MS.selectLeave;
      const t = clamp01((now - revealStart) / TRANSITION_MS.entryArrive);
      const z = ARRIVE_HANDOFF * (1 - easeOut(t)); // handoff size -> 0 (idle)
      return {
        scale: config.scale * (1 + z * LAUNCH_GROW),
        z: baseZ + z * LAUNCH_DIST,
        xMix: 1 - z,
        spin: z,
      };
    }
    return idle;
  };

  useFrame((_, delta) => {
    if (groupRef.current) {
      const tf = computeTransform();

      // Slightly accelerate rotation during the transition animation.
      spinRef.current += delta * config.rotationSpeed * (1 + tf.spin * 5);

      // When the tab changes, smoothly move toward the target angle (0 <-> π) for a left/right flip feel.
      if (config.reactToTab) {
        const target = authTab === "signup" ? Math.PI : 0;
        flipRef.current = THREE.MathUtils.lerp(flipRef.current, target, 1 - Math.pow(0.0001, delta));
      }

      // Background planets slide to the opposite X position on tab switch.
      if (config.swipeOnTab) {
        const targetX = authTab === "signup" ? -baseX : baseX;
        swipeRef.current = THREE.MathUtils.lerp(swipeRef.current, targetX, 1 - Math.pow(0.0009, delta));
        groupRef.current.position.x = swipeRef.current;
      }

      // Main planet: apply the zoom-in-on-entry / rise-to-background-on-Back transform.
      if (config.reactToTab) {
        groupRef.current.scale.setScalar(tf.scale);
        groupRef.current.position.z = tf.z;
        groupRef.current.position.x = swipeRef.current * tf.xMix;
      }

      groupRef.current.rotation.x = tilt[0];
      groupRef.current.rotation.y = spinRef.current + flipRef.current;
      groupRef.current.rotation.z = tilt[2];
    }

    if (cloudRef.current) {
      cloudRef.current.rotation.y += delta * (config.rotationSpeed + 0.025);
    }
  }, -3);

  return (
    <group ref={groupRef} position={config.position} scale={config.scale}>
      {config.useSnowyRenderer ? (
        <SnowyPlanetWorldRenderer physics={false} />
      ) : (
        <>
          {geometry.snowyPlanetGeometry.map((chunkGeo, idx) => (
            <mesh key={idx} geometry={chunkGeo}>
              <meshStandardMaterial
                vertexColors
                color={config.terrainTint}
                roughness={0.96}
                metalness={0.04}
                flatShading
              />
            </mesh>
          ))}

          <mesh>
            <sphereGeometry args={[planetSettings.radius - 15, 96, 96]} />
            <meshStandardMaterial
              color={config.waterColor}
              transparent
              opacity={0.48}
              roughness={0.42}
              metalness={0.02}
            />
          </mesh>

          <mesh ref={cloudRef} scale={1.018}>
            <sphereGeometry args={[planetSettings.radius, 96, 96]} />
            <meshStandardMaterial
              color={config.cloudColor}
              transparent
              opacity={0.12}
              roughness={0.78}
              depthWrite={false}
            />
          </mesh>
        </>
      )}

      <mesh scale={1.075}>
        <sphereGeometry args={[planetSettings.radius, 96, 96]} />
        <meshBasicMaterial
          color={config.atmosphereColor}
          transparent
          opacity={0.07}
          side={THREE.BackSide}
          depthWrite={false}
        />
      </mesh>

      {config.ring && (
        <mesh rotation={[Math.PI / 2.12, 0.12, -0.18]}>
          <ringGeometry args={[planetSettings.radius * 1.2, planetSettings.radius * 1.68, 160]} />
          <meshBasicMaterial color={config.cloudColor} transparent opacity={0.2} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

function PlanetSystem() {
  const planets = useMemo<PlanetBodyConfig[]>(
    () => [
      {
        position: [470, -70, -120],
        scale: 0.88,
        terrainTint: snowGlobePalette.snow,
        waterColor: snowGlobePalette.water,
        cloudColor: snowGlobePalette.foam,
        atmosphereColor: snowGlobePalette.ice,
        rotationSpeed: 0.035,
        reactToTab: true,
        swipeOnTab: true,
        useSnowyRenderer: true,
      },
      {
        position: [-980, 330, -1700],
        scale: 0.33,
        terrainTint: "#f0a86d",
        waterColor: "#7b2d1e",
        cloudColor: "#ffd8aa",
        atmosphereColor: "#ff9a45",
        rotationSpeed: 0.024,
        tilt: [-0.06, 0, 0.08],
        ring: true,
        swipeOnTab: true,
      },
      {
        position: [1160, 420, -2300],
        scale: 0.22,
        terrainTint: "#b7a5ff",
        waterColor: "#493273",
        cloudColor: "#eee8ff",
        atmosphereColor: "#bca7ff",
        rotationSpeed: 0.031,
        tilt: [-0.12, 0, -0.12],
        swipeOnTab: true,
      },
      {
        position: [-1250, -390, -1220],
        scale: 0.16,
        terrainTint: "#d4d0bd",
        waterColor: "#5c6c73",
        cloudColor: "#f4f2e8",
        atmosphereColor: "#dbe8ff",
        rotationSpeed: 0.047,
        tilt: [-0.04, 0, 0.18],
        swipeOnTab: true,
      },
    ],
    [],
  );

  return (
    <>
      {planets.map((planet) => (
        <PlanetBody config={planet} key={`${planet.position.join("-")}-${planet.scale}`} />
      ))}
    </>
  );
}

function Scene() {
  return (
    <>
      <color attach="background" args={[snowGlobePalette.space]} />
      <ambientLight intensity={0.48} color={snowGlobePalette.skyLight} />
      <directionalLight position={[1000, 680, 820]} intensity={3.65} color={snowGlobePalette.sunlight} />
      <pointLight position={[-1200, -260, -700]} color={snowGlobePalette.groundBounce} intensity={1.2} />
      <pointLight position={[0, -620, 520]} color={snowGlobePalette.ice} intensity={0.76} />
      <Stars />
      <TwinkleStars />
      <NebulaDust />
      <Meteors />
      <PlanetSystem />
    </>
  );
}

export default function PlanetBackground() {
  return (
    <Canvas
      frameloop="always"
      camera={{ position: [0, 150, 1720], fov: 46, near: 1, far: 50000 }}
      gl={createWebGPURenderer}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100vw",
        height: "100vh",
        pointerEvents: "none",
        zIndex: 0,
      }}
    >
      <Suspense fallback={null}>
        <PlanetGeometryBoundary>
          <GraphicsRuntimeBridge scope="menu">
            <Scene />
          </GraphicsRuntimeBridge>
        </PlanetGeometryBoundary>
      </Suspense>
    </Canvas>
  );
}

import { Canvas, useFrame } from "@react-three/fiber";
import GraphicsRuntimeBridge from '@/features/graphic/settings/GraphicsRuntimeBridge';
import { createWebGPURenderer } from "@/features/graphic/renderer/createWebGPURenderer";
import HtmlButton from "@/features/ui/components/HtmlButton";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import { useEntryUiStore, TRANSITION_MS } from "@/scenes/stores/useEntryUiStore";
import { planetSettings } from "@/features/planet/constants";
import SnowyPlanetWorldRenderer from '@/features/planet/snow/rendering/SnowyPlanetWorldRenderer';
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import "@/features/ui/styles/planet-select-screen.css";
import { snowGlobePalette } from "@/features/graphic/visualPalette";

/** Entry 행성이 화면을 채우는 근접 상태와 연결되는 큰 스케일(핸드오프) */
const HANDOFF_SCALE = 3.4;

type PlanetOption = {
  scene: string;
  name: string;
  subtitle: string;
  description: string;
  theme: "snow" | "ember" | "violet";
  locked: boolean;
};

const PLANETS: PlanetOption[] = [
  {
    scene: "PLANET",
    name: "Snow Planet",
    subtitle: "Open World",
    description: "A wide snowy planet with water, terrain, and free exploration.",
    theme: "snow",
    locked: false,
  },
  {
    scene: "EMBER_PLANET",
    name: "Ember Planet",
    subtitle: "Coming Soon",
    description: "This destination is still being formed in orbit.",
    theme: "ember",
    locked: true,
  },
  {
    scene: "VIOLET_PLANET",
    name: "Violet Planet",
    subtitle: "Locked",
    description: "Planet access is currently locked.",
    theme: "violet",
    locked: true,
  },
];

const PLANET_PREVIEW_SCALE = 0.82;

// Procedurally generates a canvas-based planet surface texture (gradient + random bands/spots) per theme.
function createPlanetTexture(theme: PlanetOption["theme"]) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const context = canvas.getContext("2d");

  if (!context) {
    return null;
  }

  const palette = {
    snow: [snowGlobePalette.snow, snowGlobePalette.ice, snowGlobePalette.deepWater, snowGlobePalette.foam],
    ember: ["#2c1410", "#8f3923", "#f2a45a", "#ffd9a1"],
    violet: ["#161328", "#47326f", "#8f75d7", "#d7c8ff"],
  }[theme];

  const base = context.createLinearGradient(0, 0, canvas.width, canvas.height);
  base.addColorStop(0, palette[0]);
  base.addColorStop(0.42, palette[1]);
  base.addColorStop(0.72, palette[2]);
  base.addColorStop(1, palette[0]);
  context.fillStyle = base;
  context.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < 34; i += 1) {
    const y = Math.random() * canvas.height;
    const height = 10 + Math.random() * 54;
    const alpha = 0.05 + Math.random() * 0.11;
    context.fillStyle = i % 3 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    context.beginPath();
    context.ellipse(
      canvas.width * (0.35 + Math.random() * 0.3),
      y,
      canvas.width * (0.34 + Math.random() * 0.28),
      height,
      Math.random() * 0.18,
      0,
      Math.PI * 2,
    );
    context.fill();
  }

  for (let i = 0; i < 120; i += 1) {
    const radius = 4 + Math.random() * 28;
    context.fillStyle = `rgba(255,255,255,${0.035 + Math.random() * 0.08})`;
    context.beginPath();
    context.arc(Math.random() * canvas.width, Math.random() * canvas.height, radius, 0, Math.PI * 2);
    context.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

// Renders a starfield background as a point cloud distributed on random spherical shells.
function Stars() {
  const geometry = useMemo(() => {
    const count = 1400;
    const positions = new Float32Array(count * 3);

    for (let i = 0; i < count; i += 1) {
      // Uniformly sample a random direction on the sphere and a random radius band.
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const radius = 2800 + Math.random() * 5200;

      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = radius * Math.cos(phi);
    }

    const points = new THREE.BufferGeometry();
    points.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return points;
  }, []);

  return (
    <points geometry={geometry}>
      <pointsMaterial color="#ffffff" size={3.2} sizeAttenuation transparent opacity={0.78} />
    </points>
  );
}

// Renders one selectable planet preview and animates its rotation/scale/position across selection,
// launch, and arrive/leave transitions.
function SelectablePlanet({
  planet,
  launching,
  arriving,
  leaving,
}: {
  planet: PlanetOption;
  launching: boolean;
  arriving: boolean;
  leaving: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const cloudRef = useRef<THREE.Mesh>(null);
  const planetTexture = useMemo(() => createPlanetTexture(planet.theme), [planet.theme]);
  const isLocked = planet.locked;
  const initedRef = useRef(false);

  useFrame((_, delta) => {
    if (!groupRef.current) return;

    // Entry에서 막 도착했다면 큰 스케일에서 시작해 자리로 안착(연결)시킨다.
    if (!initedRef.current) {
      initedRef.current = true;
      if (arriving) groupRef.current.scale.setScalar(HANDOFF_SCALE);
    }

    groupRef.current.rotation.y += delta * (launching ? 1.45 : 0.18);
    groupRef.current.rotation.x = THREE.MathUtils.lerp(
      groupRef.current.rotation.x,
      launching ? -0.28 : -0.08,
      0.04,
    );

    // launching: 게임 입장(확대) / leaving: Back으로 멀어지며 Entry 메인행성 위치(오른쪽)로 흘러간다.
    const targetScale = launching ? 3.6 : leaving ? 0.62 : PLANET_PREVIEW_SCALE;
    const lerpK = launching ? 0.035 : leaving ? 0.045 : 0.06;
    const nextScale = THREE.MathUtils.lerp(groupRef.current.scale.x, targetScale, lerpK);
    groupRef.current.scale.setScalar(nextScale);

    // Back 시 행성을 화면 오른쪽/뒤로 부드럽게 흘려보내 Entry 메인행성 위치와 연결한다.
    const pos = groupRef.current.position;
    pos.x = THREE.MathUtils.lerp(pos.x, leaving ? 520 : 0, 0.045);
    pos.y = THREE.MathUtils.lerp(pos.y, leaving ? -70 : 0, 0.045);
    pos.z = THREE.MathUtils.lerp(pos.z, leaving ? -260 : 0, 0.045);

    if (cloudRef.current) {
      cloudRef.current.rotation.y += delta * 0.09;
    }
  }, -3);

  return (
    <group ref={groupRef} scale={PLANET_PREVIEW_SCALE}>
      {isLocked ? (
        <>
          <mesh>
            <sphereGeometry args={[planetSettings.radius, 72, 72]} />
            <meshStandardMaterial
              map={planetTexture}
              color="#ffffff"
              roughness={0.82}
              metalness={0.03}
            />
          </mesh>
          <mesh ref={cloudRef} scale={1.018}>
            <sphereGeometry args={[planetSettings.radius, 96, 96]} />
            <meshStandardMaterial
              color={planet.theme === "ember" ? "#ffe1bf" : "#eee6ff"}
              transparent
              opacity={0.14}
              roughness={0.92}
              depthWrite={false}
            />
          </mesh>
          <mesh scale={1.075}>
            <sphereGeometry args={[planetSettings.radius, 96, 96]} />
            <meshBasicMaterial
              color={planet.theme === "ember" ? "#ff9b4c" : "#bda9ff"}
              transparent
              opacity={0.09}
              side={THREE.BackSide}
              depthWrite={false}
            />
          </mesh>
          {planet.theme === "ember" && (
            <mesh rotation={[Math.PI / 2.08, 0.16, 0.12]}>
              <ringGeometry args={[planetSettings.radius * 1.18, planetSettings.radius * 1.62, 128]} />
              <meshBasicMaterial color="#ffd59a" transparent opacity={0.24} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
          )}
        </>
      ) : (
        <SnowyPlanetWorldRenderer physics={false} icePlates />
      )}
    </group>
  );
}

// Sets up the 3D canvas (camera, lights, starfield) wrapping the selected planet preview.
function PlanetPreview({
  planet,
  launching,
  arriving,
  leaving,
}: {
  planet: PlanetOption;
  launching: boolean;
  arriving: boolean;
  leaving: boolean;
}) {
  // Pick an accent light color matching the planet's theme.
  const lightColor = planet.theme === "snow" ? snowGlobePalette.sunlight : planet.theme === "ember" ? "#ffd194" : "#e9dcff";

  return (
    <Canvas
      camera={{ position: [0, 120, 1500], fov: 38, near: 1, far: 16000 }}
      gl={createWebGPURenderer}
      className="ps__canvas"
    >
      <GraphicsRuntimeBridge scope="menu">
      <color attach="background" args={[snowGlobePalette.space]} />
      <ambientLight intensity={0.72} color={snowGlobePalette.skyLight} />
      <directionalLight position={[900, 700, 650]} intensity={3.2} color={lightColor} />
      <pointLight position={[-900, -260, -460]} intensity={1.35} color={snowGlobePalette.groundBounce} />
      <pointLight position={[360, -520, 420]} intensity={0.86} color={snowGlobePalette.ice} />
      <Stars />
      <SelectablePlanet planet={planet} launching={launching} arriving={arriving} leaving={leaving} />
      </GraphicsRuntimeBridge>
    </Canvas>
  );
}

export default function PlanetSelectScreen() {
  const setCurrentScene = useSceneStore((state) => state.setCurrentScene);
  const transition = useEntryUiStore((state) => state.transition);
  const beginTransition = useEntryUiStore((state) => state.beginTransition);
  const resetTransition = useEntryUiStore((state) => state.resetTransition);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isLaunching, setIsLaunching] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const selectedPlanet = PLANETS[selectedIndex];

  const arriving = transition === "enterToSelect";

  // Entry에서 도착했다면 행성이 안착한 뒤 idle로 복귀. (UI 진입 연출은 CSS ps-rise가 담당)
  useEffect(() => {
    if (arriving) {
      const timer = window.setTimeout(() => resetTransition(), TRANSITION_MS.selectArrive);
      return () => window.clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const busy = isLaunching || isLeaving;

  // Cycle the selected planet index, wrapping around the list; ignored while a transition is in progress.
  const moveSelection = (direction: -1 | 1) => {
    if (busy) return;
    setSelectedIndex((current) => (current + direction + PLANETS.length) % PLANETS.length);
  };

  // Begin the launch animation and switch to the chosen planet's scene once it completes.
  const handleSelect = () => {
    if (selectedPlanet.locked || busy) return;
    setIsLaunching(true);
    window.setTimeout(() => setCurrentScene(selectedPlanet.scene), 980);
  };

  // Back: 행성이 뒤로 빨려들어가며 Entry 행성과 연결되도록 전환.
  const handleBackToEntry = () => {
    if (busy) return;
    setIsLeaving(true);
    beginTransition("selectToEnter");
    window.setTimeout(() => setCurrentScene("ENTRY"), TRANSITION_MS.selectLeave);
  };

  return (
    <div className={`ps ps--${selectedPlanet.theme}${isLaunching ? " ps--launching" : ""}`}>
      <PlanetPreview planet={selectedPlanet} launching={isLaunching} arriving={arriving} leaving={isLeaving} />
      <div className="ps__vignette" />
      <div className="ps__warp" />

      <main className={`ps__overlay${isLeaving ? " ps__overlay--leaving" : ""}`}>
        <header className="ps__header">
          <h1 className="ps__title">Choose Your Planet</h1>
        </header>

        <section className="ps__selector" aria-label="Planet destinations">
          <button
            className="ps__arrow"
            type="button"
            onClick={() => moveSelection(-1)}
            aria-label="Previous planet"
            disabled={busy}
          >
            <span className="ps__arrow-icon" aria-hidden="true">&lt;</span>
          </button>

          <div className="ps__planet-info">
            <p className="ps__kicker">{selectedPlanet.subtitle}</p>
            <h2 className="ps__planet-name">{selectedPlanet.name}</h2>
            <p className="ps__description">{selectedPlanet.description}</p>

            <div className="ps__dots" aria-hidden="true">
              {PLANETS.map((planet, index) => (
                <span
                  className={`ps__dot${index === selectedIndex ? " ps__dot--active" : ""}${planet.locked ? " ps__dot--locked" : ""}`}
                  key={planet.name}
                />
              ))}
            </div>
          </div>

          <button
            className="ps__arrow"
            type="button"
            onClick={() => moveSelection(1)}
            aria-label="Next planet"
            disabled={busy}
          >
            <span className="ps__arrow-icon" aria-hidden="true">&gt;</span>
          </button>
        </section>

        <div className="ps__actions">
          <HtmlButton
            variant="primary"
            size="md"
            type="button"
            onClick={handleSelect}
            disabled={selectedPlanet.locked || busy}
          >
            {selectedPlanet.locked ? "Coming Soon" : isLaunching ? "Launching" : "Select Planet"}
          </HtmlButton>

          <HtmlButton
            variant="text"
            size="sm"
            type="button"
            onClick={handleBackToEntry}
            disabled={busy}
          >
            Back to Entry
          </HtmlButton>
        </div>
      </main>

      {selectedPlanet.locked && <span className="ps__lock">LOCKED</span>}
      <span className="ps__version">v0.1.0 alpha</span>
    </div>
  );
}

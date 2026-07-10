import { Canvas } from "@react-three/fiber"
import { Suspense, useContext, useEffect, useRef, type ReactNode } from "react"
import { renderSettings, keyboardControlMap } from "@/global/constants";
import { KeyboardControls } from "@react-three/drei";
import { SceneManager } from "@/scenes/SceneManager";
import { useAuthStateListener } from "@/features/accounts/auth/hooks/useAuthStateListener";
import DebugCameraRenderer from "@/features/camera/DebugCameraRenderer";
import BasicCameraRenderer from "@/features/camera/BasicCameraRenderer";
import PostProcessingManager from "@/features/graphic/postprocessing/PostprocessingManager";
import AuthManager from "@/features/accounts/auth/components/authManager";
import { NetworkManager } from "@/features/network/NetworkManager";
import { SnowHudManager } from "@/features/ui/components/SnowHudManager";
import EntryScreen from "@/scenes/EntryScreen";
import PlanetSelectScreen from "@/scenes/PlanetSelectScreen";
import PlanetBackground from "@/scenes/PlanetBackground";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import { useEntryUiStore, TRANSITION_MS } from "@/scenes/stores/useEntryUiStore";
import LoadingScreen from "@/features/ui/components/LoadingScreen";
import { LevaContext } from "@/global/components/canvas/helpers/LevaContext";
import { PhysicsWrapper } from "@/global/components/PhysicsWrapper";
import SceneMonitor from "@/global/components/canvas/helpers/SceneMonitor";
import { CSMProvider } from "@/features/shadow/CSMProvider";
import SnowballScoreboard from "@/features/snowball/SnowballScoreboard";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";

/**
 * Entry ↔ PlanetSelect 씬 전환 시 Canvas가 교체되는 공백(로딩 멈칫)을 가려
 * 두 행성이 자연스럽게 이어지도록 하는 풀스크린 베일.
 * App에 상주하므로 씬이 바뀌어도 유지된다.
 */
function TransitionVeil() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    const ramp = (x: number) => Math.max(0, Math.min(1, x));

    const tick = () => {
      const el = ref.current;
      if (el) {
        const { transition, transitionStart } = useEntryUiStore.getState();
        const elapsed = performance.now() - transitionStart;
        let opacity = 0;
        let color = "#e9f9ff";

        if (transition === "enterToSelect") {
          // 입장: 행성이 화면을 채운 직후 밝게 덮었다가, 선택씬에서 걷힌다.
          const E = TRANSITION_MS.enterToSelect;
          const S = TRANSITION_MS.selectArrive;
          color = "#e9f9ff";
          if (elapsed < 0.72 * E) opacity = 0;
          else if (elapsed < E) opacity = ramp((elapsed - 0.72 * E) / (0.28 * E));
          else opacity = ramp(1 - (elapsed - E) / (0.5 * S));
        }
        // selectToEnter(Back)는 메인 행성이 그대로 이어져 안착하므로 화면 전체를 덮지 않는다.
        // (베일 플래시가 UI·배경 행성을 가렸다 되살리는 깜빡임을 만들어 제거함)

        el.style.opacity = String(opacity);
        el.style.background = color;
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        opacity: 0,
        pointerEvents: "none",
        zIndex: 60,
      }}
    />
  );
}

function GameCanvas() {
  const leva = useContext(LevaContext);
  const currentScene = useSceneStore((state) => state.currentScene);
  const basicCamera = useCameraStore((state) => state.basicCameraRef);
  const debugInitialPosition = basicCamera
    ? basicCamera.position.toArray() as [number, number, number]
    : undefined;

  return (
    <>
      <KeyboardControls map={keyboardControlMap}>
        <Canvas
          gl={{
            antialias: renderSettings.antialiasing,
            powerPreference: renderSettings.powerPreference,
          }}
          shadows={renderSettings.shadowMapType}
          linear={leva.postprocessing ? false : true}
          flat={leva.postprocessing ? false : true}
          style={{ width: "100vw", height: "100vh", display: "block" }}
          resize={{ scroll: false }}
        >
          {leva.sceneMonitor && <SceneMonitor />}
          <Suspense>
            {leva.postprocessing && <PostProcessingManager mode={"snowy"} />}
            <PhysicsWrapper>
              <BasicCameraRenderer makeDefault={!leva.debugCamera} inputEnabled={!leva.debugCamera} />
              {leva.debugCamera && <DebugCameraRenderer initialPosition={debugInitialPosition} />}
              <CSMProvider lightIntensity={1.5} />
              <SceneManager current={currentScene} />
            </PhysicsWrapper>
          </Suspense>
        </Canvas>
      </KeyboardControls>
      {currentScene === "PLANET" && <SnowballScoreboard />}
      <LoadingScreen />
      <AuthManager />
      <NetworkManager />
      <SnowHudManager />
    </>
  );
}

function App() {
  useAuthStateListener();
  const currentScene = useSceneStore((state) => state.currentScene);

  let scene: ReactNode;
  if (currentScene === "ENTRY") {
    scene = <EntryScreen />;
  } else if (currentScene === "PLANET_SELECT") {
    scene = <PlanetSelectScreen />;
  } else {
    scene = <GameCanvas />;
  }

  // 배경 행성 Canvas는 Entry ↔ PlanetSelect 동안 App에 상주시킨다.
  // (EntryScreen 안에 두면 Back으로 돌아올 때마다 Canvas가 새로 마운트되어
  //  행성이 사라졌다 다시 생기는 깜빡임이 발생한다. App에 두면 재마운트가 없다.)
  const showPlanetBackground =
    currentScene === "ENTRY" || currentScene === "PLANET_SELECT";

  return (
    <>
      {showPlanetBackground && <PlanetBackground />}
      {scene}
      <TransitionVeil />
    </>
  );
}

export default App

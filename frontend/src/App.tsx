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
import { DebugHudManager } from "@/features/ui/components/DebugHudManager";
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
import { PlayerDeathOverlayHost } from "@/scenes/PlayerDeathOverlayHost";
import type { SceneType } from "@/scenes/types";
import { snowGlobePalette } from "@/features/graphic/visualPalette";
import ShaderCompileTracker from "@/global/components/canvas/helpers/ShaderCompileTracker";
import PlanetGeometryBoundary from "@/features/planet/PlanetGeometryBoundary";
import ScenePreparationTracker from "@/global/components/canvas/helpers/ScenePreparationTracker";
import { getTimeLightState, SunPositionGizmo, TimeSystem } from "@/features/time";
import { AudioManager } from "@/features/audio/AudioManager";
import ToonShadingManager from "@/features/graphic/toon/ToonShadingManager";

/**
 * A fullscreen veil that hides the gap (loading stutter) caused by the Canvas
 * being replaced during the Entry <-> PlanetSelect scene transition,
 * so the two planets appear to connect naturally.
 * It lives in App, so it persists even when the scene changes.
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
          // Enter: right after the planet fills the screen, brighten and cover it, then lift the cover in the select scene.
          const E = TRANSITION_MS.enterToSelect;
          const S = TRANSITION_MS.selectArrive;
          color = "#e9f9ff";
          if (elapsed < 0.72 * E) opacity = 0;
          else if (elapsed < E) opacity = ramp((elapsed - 0.72 * E) / (0.28 * E));
          else opacity = ramp(1 - (elapsed - E) / (0.5 * S));
        }
        // selectToEnter (Back) does not cover the whole screen, since the main planet continues on and settles into place as-is.
        // (Removed because the veil flash caused a flicker by hiding and then restoring the UI/background planet.)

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
          <AudioManager />
          <Suspense>
            <PlanetGeometryBoundary>
              {leva.postprocessing && <PostProcessingManager mode={"snowy"} />}
              <PhysicsWrapper>
                <BasicCameraRenderer makeDefault={!leva.debugCamera} inputEnabled={!leva.debugCamera} />
                {leva.debugCamera && debugInitialPosition && (
                  <DebugCameraRenderer initialPosition={debugInitialPosition} far={10000} />
                )}
                <SceneManager current={currentScene} />
                <TimeSystem />
                <ToonShadingManager
                  enabled={leva.toon.enabled}
                  bands={leva.toon.bands}
                  softness={leva.toon.softness}
                />
                {leva.debugCamera && <SunPositionGizmo />}
                {currentScene !== "SOUND" &&
                  <CSMProvider
                    lightIntensity={1.5}
                    lightColor={snowGlobePalette.sunlight}
                    getLightState={getTimeLightState}
                  />
                }
                <ScenePreparationTracker />
                <ShaderCompileTracker />
              </PhysicsWrapper>
            </PlanetGeometryBoundary>
          </Suspense>
        </Canvas>
      </KeyboardControls>
      {currentScene === "PLANET" && <SnowballScoreboard />}
      <LoadingScreen />
      <AuthManager />
      <DebugHudManager />
      <PlayerDeathOverlayHost currentScene={currentScene as SceneType} />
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
  } else if (currentScene === "SESSION_SELECT") {
    scene = null;
  } else {
    scene = <GameCanvas />;
  }

  // Keep the background planet Canvas resident in App during Entry <-> PlanetSelect.
  // (If placed inside EntryScreen, the Canvas would remount every time Back is pressed,
  //  causing a flicker where the planet disappears and reappears. Keeping it in App avoids remounting.)
  const showPlanetBackground =
    currentScene === "ENTRY" || currentScene === "PLANET_SELECT" || currentScene === "SESSION_SELECT";

  const showNetwork =
    currentScene === "SESSION_SELECT" || !showPlanetBackground;

  return (
    <>
      {showPlanetBackground && <PlanetBackground />}
      {scene}
      {showNetwork && <NetworkManager sceneName={currentScene} />}
      <TransitionVeil />
    </>
  );
}

export default App

import { Canvas } from "@react-three/fiber"
import { Suspense, useEffect, useLayoutEffect, useRef, type ReactNode } from "react"
import { renderSettings, keyboardControlMap } from "@/global/constants";
import { KeyboardControls } from "@react-three/drei";
import { SceneManager } from "@/scenes/SceneManager";
import { useAuthStateListener } from "@/features/accounts/auth/hooks/useAuthStateListener";
import DebugCameraRenderer from "@/features/camera/DebugCameraRenderer";
import BasicCameraRenderer from "@/features/camera/BasicCameraRenderer";
import PostProcessingManager from "@/features/graphic/postprocessing/PostProcessingManager";
import GraphicsRuntimeBridge from '@/features/graphic/settings/GraphicsRuntimeBridge';
import GraphicsApplyOverlay from '@/features/graphic/settings/GraphicsApplyOverlay';
import AuthManager from "@/features/accounts/auth/components/authManager";
import { NetworkManager } from "@/features/network/NetworkManager";
import { DebugHudManager } from "@/features/ui/components/DebugHudManager";
import EntryScreen from "@/scenes/EntryScreen";
import PlanetSelectScreen from "@/scenes/PlanetSelectScreen";
import PlanetBackground from "@/scenes/PlanetBackground";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import { TRANSITION_MS, useEntryUiStore } from "@/scenes/stores/useEntryUiStore";
import LoadingScreen from "@/features/ui/components/LoadingScreen";
import { useLevaRuntimeStore } from '@/global/stores/useLevaRuntimeStore';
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
import { createWebGPURenderer } from "@/features/graphic/renderer/createWebGPURenderer";
import { WeatherScreenOverlay } from "@/features/weather";
import GpuPreparationProvider from '@/features/graphic/gpuPreparation/GpuPreparationProvider';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import BrowserTab from '@/features/ui/components/BrowserTab';
import { useAuthStore } from '@/features/accounts/auth/stores/useAuthStore';
import EscapeMenu from '@/features/ui/components/EscapeMenu';
import { SnowHud } from '@/features/ui/components/SnowHud';
import { PlanetUiModeSwitch } from '@/features/ui/components/PlanetUiModeSwitch';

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
  useLayoutEffect(() => {
    useLoadingStore.getState().beginLoadingSession();
  }, []);
  const currentScene = useSceneStore((state) => state.currentScene);

  return (
    <>
      <KeyboardControls map={keyboardControlMap}>
        <Canvas
          gl={createWebGPURenderer}
          shadows={renderSettings.shadowMapType}
          linear={false}
          flat={false}
          style={{ width: "100vw", height: "100vh", display: "block" }}
          resize={{ scroll: false }}
        >
          <RuntimeSceneMonitor />
          <AudioManager />
          <Suspense>
            <PlanetGeometryBoundary>
              <GpuPreparationProvider>
                <GraphicsRuntimeBridge>
                  <PostProcessingManager />
                  <PhysicsWrapper>
                    <RuntimeCameraRig />
                    <SceneManager current={currentScene} />
                    <TimeSystem />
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
                </GraphicsRuntimeBridge>
              </GpuPreparationProvider>
            </PlanetGeometryBoundary>
          </Suspense>
        </Canvas>
      </KeyboardControls>
      {currentScene === "PLANET" && <SnowballScoreboard />}
      {currentScene === "PLANET" && <SnowHud />}
      {currentScene === "PLANET" && <PlanetUiModeSwitch />}
      {currentScene === "PLANET" && <WeatherScreenOverlay />}
      <LoadingScreen />
      <AuthManager />
      <DebugHudManager />
      <PlayerDeathOverlayHost currentScene={currentScene as SceneType} />
    </>
  );
}

function RuntimeSceneMonitor() {
  const active = useLevaRuntimeStore((state) => state.sceneMonitor);
  return active ? <SceneMonitor /> : null;
}

function RuntimeCameraRig() {
  const debugCamera = useLevaRuntimeStore((state) => state.debugCamera);
  const basicCamera = useCameraStore((state) => state.basicCameraRef);
  const debugInitialPosition = basicCamera
    ? basicCamera.position.toArray() as [number, number, number]
    : undefined;

  return (
    <>
      <BasicCameraRenderer makeDefault={!debugCamera} inputEnabled={!debugCamera} />
      {debugInitialPosition && (
        <DebugCameraRenderer
          active={debugCamera}
          initialPosition={debugInitialPosition}
          far={10000}
        />
      )}
      {debugCamera && <SunPositionGizmo />}
    </>
  );
}

function App() {
  useAuthStateListener();
  const storedScene = useSceneStore((state) => state.currentScene);
  const isAuthLoading = useAuthStore((state) => state.isLoading);

  // Scene persistence is restored synchronously, while Firebase authentication
  // is restored asynchronously. Keep the app in the resident Entry lobby until
  // auth settles so a persisted game scene cannot briefly mount its Canvas and
  // network connection only to tear both down again when auth sends us to Entry.
  const currentScene = isAuthLoading ? "ENTRY" : storedScene;

  let scene: ReactNode;
  if (currentScene === "ENTRY") {
    scene = <EntryScreen />;
  } else if (currentScene === "PLANET_SELECT") {
    // PlanetSelect is kept mounted below while the lobby is resident so its
    // first layout/style pass never lands on the transition frame.
    scene = null;
  } else if (currentScene === "SESSION_SELECT") {
    scene = null;
  } else {
    scene = <GameCanvas />;
  }

  const showNetwork =
    currentScene !== "ENTRY" && currentScene !== "PLANET_SELECT";
  const showPlanetBackground =
    currentScene === "ENTRY" || currentScene === "PLANET_SELECT" || currentScene === "SESSION_SELECT";

  return (
    <>
      <BrowserTab />
      <EscapeMenu />
      {showPlanetBackground && <PlanetBackground />}
      {scene}
      {showPlanetBackground && (
        <PlanetSelectScreen active={currentScene === "PLANET_SELECT"} />
      )}
      {showNetwork && <NetworkManager sceneName={currentScene} />}
      <TransitionVeil />
      <GraphicsApplyOverlay />
    </>
  );
}

export default App

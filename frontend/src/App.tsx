import { Canvas } from "@react-three/fiber"
import { Suspense, useLayoutEffect, type ReactNode } from "react"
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
import GpuPreparationProvider from '@/features/graphic/gpuPreparation/GpuPreparationProvider';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import BrowserTab from '@/features/ui/components/BrowserTab';
import { useAuthStore } from '@/features/accounts/auth/stores/useAuthStore';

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
                <RuntimePostProcessing />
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
              </GpuPreparationProvider>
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

function RuntimeSceneMonitor() {
  const active = useLevaRuntimeStore((state) => state.sceneMonitor);
  return active ? <SceneMonitor /> : null;
}

function RuntimePostProcessing() {
  const active = useLevaRuntimeStore((state) => state.postprocessing);
  // Do not construct the WebGPU post-processing graph while disabled. Merely
  // passing active=false still builds its invalid TSL nodes during mount.
  return active ? <PostProcessingManager active /> : null;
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
      {showPlanetBackground && <PlanetBackground />}
      {scene}
      {showPlanetBackground && (
        <PlanetSelectScreen active={currentScene === "PLANET_SELECT"} />
      )}
      {showNetwork && <NetworkManager sceneName={currentScene} />}
    </>
  );
}

export default App

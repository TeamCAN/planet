import { Canvas } from "@react-three/fiber"
import { Suspense, useLayoutEffect, useState, type ReactNode } from "react"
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
import { CelestialVisuals, getTimeLightState, SunPositionGizmo, TimeSystem } from "@/features/time";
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
import { usePlanetUiModeStore } from '@/features/ui/stores/usePlanetUiModeStore';
import PlayerCompass from '@/features/ui/components/PlayerCompass';
import { useSpawnStore } from '@/features/spawn/stores/useSpawnStore';
import { useEntryUiStore } from '@/scenes/stores/useEntryUiStore';

import PlanetReturnOverlay from '@/scenes/PlanetReturnOverlay';
import { usePlanetReturnStore } from '@/scenes/stores/usePlanetReturnStore';

function GameCanvas() {
  useLayoutEffect(() => {
    useLoadingStore.getState().beginLoadingSession();
  }, []);
  const currentScene = useSceneStore((state) => state.currentScene);
  const isTransitionComplete = useLoadingStore((state) => state.isTransitionComplete);

  return (
    <>
      <div className="game-world-reveal game-world-reveal--active">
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
                    <CelestialVisuals />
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
      </div>
      <div className={`game-hud-reveal${isTransitionComplete ? ' game-hud-reveal--active' : ''}`}>
        {currentScene === "PLANET" && <SnowballScoreboard />}
        {currentScene === "PLANET" && <PlayerCompass />}
        {currentScene === "PLANET" && <SnowHud />}
        {currentScene === "PLANET" && <PlanetUiModeSwitch />}
        {currentScene === "PLANET" && <WeatherScreenOverlay />}
      </div>
      <LoadingScreen />
      <AuthManager />
      <DebugHudManager />
      <PlayerDeathOverlayHost currentScene={currentScene as SceneType} />
    </>
  );
}

function RuntimeSceneMonitor() {
  const active = useLevaRuntimeStore((state) => state.sceneMonitor);
  const currentScene = useSceneStore((state) => state.currentScene);
  const planetUiMode = usePlanetUiModeStore((state) => state.mode);
  const visible = active && (currentScene !== 'PLANET' || planetUiMode === 'development');
  return visible ? <SceneMonitor /> : null;
}

function RuntimeCameraRig() {
  const currentScene = useSceneStore((state) => state.currentScene);
  const debugCamera = useLevaRuntimeStore((state) => state.debugCamera);
  const basicCamera = useCameraStore((state) => state.basicCameraRef);
  const landingCamera = useSpawnStore((state) => state.landingCamera);
  const debugInitialPosition = basicCamera
    ? basicCamera.position.toArray() as [number, number, number]
    : undefined;

  return (
    <>
      <BasicCameraRenderer
        makeDefault={!debugCamera}
        inputEnabled={!debugCamera}
        far={currentScene === 'PLANET' ? 4000 : 1000}
        initialPosition={landingCamera?.position}
        initialLookAt={landingCamera?.lookAt}
        initialUp={landingCamera?.up}
      />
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

  // Canvas children read the scene store directly. Rendering Entry over a
  // restored PLANET would still start gameplay underneath the auth screen.
  if (isAuthLoading && storedScene !== "ENTRY") {
    return <><BrowserTab /><LoadingScreen presentationOnly /></>;
  }
  const currentScene = storedScene;

  let scene: ReactNode;
  if (currentScene === "ENTRY") {
    scene = <EntryScreen />;
  } else if (currentScene === "PLANET_SELECT") {
    scene = null;
  } else if (currentScene === "SESSION_SELECT") {
    scene = null;
  } else if (currentScene === "PLANET") {
    // Planet gameplay is activated inside the resident lobby Canvas.
    scene = null;
  } else {
    scene = <GameCanvas key={currentScene} />;
  }

  const showNetwork =
    currentScene !== "ENTRY" && currentScene !== "PLANET_SELECT";
  const showLobbyScene =
    currentScene === "PLANET_SELECT" || currentScene === "SESSION_SELECT";
  // Keep the shared planet Canvas mounted behind Entry so geometry hydration,
  // cache loading, and GPU preparation happen before the user clicks Enter.
  // Entry's opaque layer sits above it, and the same Canvas is reused by the
  // planet-selection scene without a costly remount on the click frame.
  const showPlanetBackground = currentScene === "ENTRY" || showLobbyScene;
  const showSharedPlanet = currentScene === "PLANET";

  return (
    <>
      <BrowserTab />
      <EscapeMenu />
      {(showPlanetBackground || showSharedPlanet) && <PlanetBackground />}
      {scene}
      {currentScene === "PLANET_SELECT" && (
        <PlanetSelectScreen active={currentScene === "PLANET_SELECT"} />
      )}
      {currentScene === "SESSION_SELECT" && <LoadingScreen lobby />}
      {showNetwork && <NetworkManager sceneName={currentScene} />}
      {showSharedPlanet && (
        <>
          <PlanetGameplayOverlay />
          <AuthManager />
          <DebugHudManager />
          <PlayerDeathOverlayHost currentScene="PLANET" />
        </>
      )}
      <GraphicsApplyOverlay />
      <PlanetReturnOverlay />
    </>
  );
}

function PlanetGameplayOverlay() {
  const resourcesReady = useEntryUiStore((state) => state.resourcesReady);
  const isTransitionComplete = useLoadingStore((state) => state.isTransitionComplete);
  // Capture the entry path once: becoming ready must not unmount the loader
  // before its fade and physics handoff finish.
  const [needsLoading] = useState(() =>
    !useEntryUiStore.getState().resourcesReady || !useSpawnStore.getState().landingCamera,
  );
  const returning = usePlanetReturnStore(state => state.phase !== 'idle');
  const showHud = !returning && (!needsLoading || isTransitionComplete);
  return (
    <>
      {needsLoading && <LoadingScreen worldReady={resourcesReady} waitForPlayer />}
      <div className={`game-hud-reveal${showHud ? ' game-hud-reveal--active' : ''}`} inert={!showHud} aria-hidden={!showHud}>
        <SnowballScoreboard />
        <PlayerCompass />
        <SnowHud />
        <PlanetUiModeSwitch />
        <WeatherScreenOverlay />
      </div>
    </>
  );
}

export default App

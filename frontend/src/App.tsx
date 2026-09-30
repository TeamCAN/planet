import { Canvas } from "@react-three/fiber"
import { Suspense, useEffect, useLayoutEffect, useState, type ReactNode } from "react"
import { renderSettings, keyboardControlMap } from "@/global/constants";
import { KeyboardControls, useProgress } from "@react-three/drei";
import { SceneManager } from "@/scenes/SceneManager";
import { useAuthStateListener } from "@/features/accounts/auth/hooks/useAuthStateListener";
import { useSettingsSync } from '@/features/accounts/settings/hooks/useSettingsSync';
import DebugCameraRenderer from "@/features/camera/DebugCameraRenderer";
import BasicCameraRenderer from "@/features/camera/BasicCameraRenderer";
import PostProcessingManager from "@/features/graphic/postprocessing/PostProcessingManager";
import GraphicsRuntimeBridge from '@/features/graphic/settings/GraphicsRuntimeBridge';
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
import KillFeed from "@/features/killFeed/components/KillFeed";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import { PlayerDeathOverlayHost } from "@/scenes/PlayerDeathOverlayHost";
import type { SceneType } from "@/scenes/types";
import { snowGlobePalette } from "@/features/graphic/visualPalette";
import ShaderCompileTracker from "@/global/components/canvas/helpers/ShaderCompileTracker";
import PlanetGeometryBoundary from "@/features/planet/PlanetGeometryBoundary";
import ScenePreparationTracker from "@/global/components/canvas/helpers/ScenePreparationTracker";
import { CelestialVisuals, getTimeLightState, SunPositionGizmo, TimeSystem } from "@/features/time";
import { AudioManager } from "@/features/audio/AudioManager";
import { UiClickSound } from "@/features/audio/UiClickSound";
import { createWebGPURenderer } from "@/features/graphic/renderer/createWebGPURenderer";
import { WeatherScreenOverlay } from "@/features/weather";
import GpuPreparationProvider from '@/features/graphic/gpuPreparation/GpuPreparationProvider';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import BrowserTab from '@/features/ui/components/BrowserTab';
import { useAuthStore } from '@/features/accounts/auth/stores/useAuthStore';
import EscapeMenu from '@/features/ui/components/EscapeMenu';
import { SnowHud } from '@/features/ui/components/SnowHud';
import { PlanetControlsHint } from '@/features/ui/components/PlanetControlsHint';
import { MobileControls } from '@/features/ui/components/MobileControls';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';
import { mobileProfileForScene } from '@/features/ui/mobileLayout';
import { PlanetUiModeSwitch } from '@/features/ui/components/PlanetUiModeSwitch';
import { useDevelopmentMode } from '@/features/ui/hooks/useDevelopmentMode';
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
      <div className="game-world-reveal game-world-reveal--active game-touch-surface">
        <KeyboardControls map={keyboardControlMap}>
        <Canvas
          gl={createWebGPURenderer}
          shadows={renderSettings.shadowMapType}
          linear={false}
          flat={false}
          style={{ width: "100%", height: "100%", display: "block" }}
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
        {currentScene === "PLANET" && <KillFeed />}
        {currentScene === "PLANET" && <PlanetControlsHint />}
        <PlanetUiModeSwitch />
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
  const developmentMode = useDevelopmentMode();
  const visible = active && developmentMode;
  return visible ? <SceneMonitor /> : null;
}

function RuntimeCameraRig() {
  const currentScene = useSceneStore((state) => state.currentScene);
  const debugCamera = useLevaRuntimeStore((state) => state.debugCamera);
  const developmentMode = useDevelopmentMode();
  const useDebugCamera = debugCamera && developmentMode;
  const basicCamera = useCameraStore((state) => state.basicCameraRef);
  const landingCamera = useSpawnStore((state) => state.landingCamera);
  const debugInitialPosition = basicCamera
    ? basicCamera.position.toArray() as [number, number, number]
    : undefined;

  return (
    <>
      <BasicCameraRenderer
        makeDefault={!useDebugCamera}
        inputEnabled={!useDebugCamera}
        far={currentScene === 'PLANET' || currentScene === 'EMBER_PLANET' ? 4000 : 1000}
        initialPosition={landingCamera?.position}
        initialLookAt={landingCamera?.lookAt}
        initialUp={landingCamera?.up}
      />
      {debugInitialPosition && developmentMode && (
        <DebugCameraRenderer
          active={useDebugCamera}
          initialPosition={debugInitialPosition}
          far={10000}
        />
      )}
      {useDebugCamera && <SunPositionGizmo />}
    </>
  );
}

function App() {
  useSettingsSync();
  useAuthStateListener();
  const storedScene = useSceneStore((state) => state.currentScene);
  const isAuthLoading = useAuthStore((state) => state.isLoading);

  useLayoutEffect(() => {
    if (isAuthLoading || !isMobileBrowser() || mobileProfileForScene(storedScene) === null) return;
    const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    const previousViewport = viewport?.content;
    const preventGesture = (event: Event) => event.preventDefault();
    const preventPinch = (event: TouchEvent) => {
      if (event.touches.length > 1) event.preventDefault();
    };
    if (viewport) viewport.content = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover';
    document.documentElement.classList.add('gameplay-touch-lock');
    document.documentElement.classList.add('gameplay-aspect-locked');
    const root = document.getElementById('root');
    const updateUiScale = () => {
      if (root) root.style.setProperty('--game-ui-scale', String(Math.min(1, root.clientWidth / 1920)));
    };
    const resizeObserver = root ? new ResizeObserver(updateUiScale) : null;
    if (root) resizeObserver?.observe(root);
    updateUiScale();
    document.addEventListener('gesturestart', preventGesture, { passive: false });
    document.addEventListener('gesturechange', preventGesture, { passive: false });
    document.addEventListener('touchmove', preventPinch, { passive: false });
    return () => {
      if (viewport && previousViewport !== undefined) viewport.content = previousViewport;
      document.documentElement.classList.remove('gameplay-touch-lock');
      document.documentElement.classList.remove('gameplay-aspect-locked');
      resizeObserver?.disconnect();
      root?.style.removeProperty('--game-ui-scale');
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
      document.removeEventListener('touchmove', preventPinch);
    };
  }, [isAuthLoading, storedScene]);

  // Canvas children read the scene store directly. Rendering Entry over a
  // restored PLANET would still start gameplay underneath the auth screen.
  if (isAuthLoading && storedScene !== "ENTRY") {
    return <><UiClickSound /><BrowserTab /><LoadingScreen presentationOnly /></>;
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

  const showNetwork = currentScene !== "ENTRY";
  const showLobbyScene =
    currentScene === "PLANET_SELECT" || currentScene === "SESSION_SELECT";
  // Entry는 이미지 UI만 사용하고 행성 선택·게임 사이에서 Canvas 공유
  const showPlanetBackground = showLobbyScene;
  const showSharedPlanet = currentScene === "PLANET";

  return (
    <>
      <UiClickSound />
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
      <PlanetReturnOverlay />
      {/* Visibility per scene, loading and death state is decided inside MobileControls. */}
      <MobileControls />
    </>
  );
}

function PlanetGameplayOverlay() {
  const resourcesReady = useEntryUiStore((state) => state.resourcesReady);
  const isTransitionComplete = useLoadingStore((state) => state.isTransitionComplete);
  const geometryProgress = useLoadingStore((state) => state.geometryProgress);
  const sceneProgress = useLoadingStore((state) => state.sceneProgress);
  const shaderStatus = useLoadingStore((state) => state.shaderStatus);
  const playerSpawnStatus = useLoadingStore((state) => state.playerSpawnStatus);
  const playerPhysicsFrozen = useLoadingStore((state) => state.isPlayerPhysicsFrozen);
  const { active: assetsLoading, progress, total } = useProgress();
  // Capture the entry path once: becoming ready must not unmount the loader
  // before its fade and physics handoff finish.
  const [needsLoading] = useState(() =>
    !useEntryUiStore.getState().resourcesReady || !useSpawnStore.getState().landingCamera,
  );
  const readyToReveal = resourcesReady && !assetsLoading && (total === 0 || progress >= 100)
    && geometryProgress >= 100 && sceneProgress >= 100 && shaderStatus === 'complete'
    && playerSpawnStatus === 'ready' && !playerPhysicsFrozen;
  useEffect(() => {
    if (needsLoading || !readyToReveal) return;
    let secondFrame = 0;
    let revealTimer = 0;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        revealTimer = window.setTimeout(() => {
          useLoadingStore.getState().setWorldRevealActive(true);
        }, 250);
      });
    });
    return () => {
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
      window.clearTimeout(revealTimer);
    };
  }, [needsLoading, readyToReveal]);
  const returning = usePlanetReturnStore(state => state.phase !== 'idle');
  const showHud = !returning && (!needsLoading || isTransitionComplete);
  return (
    <>
      {needsLoading && <LoadingScreen worldReady={resourcesReady} waitForPlayer />}
      <div className={`game-hud-reveal${showHud ? ' game-hud-reveal--active' : ''}`} inert={!showHud} aria-hidden={!showHud}>
        <SnowballScoreboard />
        <PlayerCompass />
        <SnowHud />
        <KillFeed />
        <PlanetControlsHint />
        <PlanetUiModeSwitch />
        <WeatherScreenOverlay />
      </div>
    </>
  );
}

export default App

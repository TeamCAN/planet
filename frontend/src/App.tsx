import { lazy, Suspense, useLayoutEffect, type ReactNode } from "react"
import { useAuthStateListener } from "@/features/accounts/auth/hooks/useAuthStateListener";
import { useSettingsSync } from '@/features/accounts/settings/hooks/useSettingsSync';
import EntryScreen from "@/scenes/EntryScreen";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import LoadingOverlay from "@/features/ui/components/LoadingOverlay";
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
import BrowserTab from '@/features/ui/components/BrowserTab';
import { useAuthStore } from '@/features/accounts/auth/stores/useAuthStore';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';
import { mobileProfileForScene } from '@/features/ui/mobileLayout';
import PlanetReturnOverlay from '@/scenes/PlanetReturnOverlay';
import { useHasLeftEntry } from '@/scenes/hooks/useHasLeftEntry';
import { useEntryUiStore } from '@/scenes/stores/useEntryUiStore';
import { networkManager, planetBackground, planetGameplayOverlay, planetSelectScreen } from '@/scenes/lobbyModules';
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

// Entry 첫 화면에는 3D 런타임(three, R3F, Rapier)이 필요 없으므로 나머지 화면은 동적 import로 분리
const PlanetBackground = planetBackground.Component;
const PlanetSelectScreen = planetSelectScreen.Component;
const PlanetGameplayOverlay = planetGameplayOverlay.Component;
const NetworkManager = networkManager.Component;
const GameCanvas = lazy(() => import("@/scenes/GameCanvas"));
const LoadingScreen = lazy(() => import("@/features/ui/components/LoadingScreen"));
const EscapeMenu = lazy(() => import('@/features/ui/components/EscapeMenu'));
const MobileControls = lazy(() => import('@/features/ui/components/MobileControls')
  .then((module) => ({ default: module.MobileControls })));

function App() {
  useSettingsSync();
  useAuthStateListener();
  const storedScene = useSceneStore((state) => state.currentScene);
  const isAuthLoading = useAuthStore((state) => state.isLoading);
  // Entry에서 숨겨지는 UI는 Entry를 처음 벗어날 때 불러온다
  const hasLeftEntry = useHasLeftEntry();
  const resourcesReady = useEntryUiStore((state) => state.resourcesReady);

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
    return <><UiClickSound /><BrowserTab /><LoadingOverlay /></>;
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

  // 지연 로드 컴포넌트마다 경계를 따로 두어, 늦게 받는 모듈 하나가 이미 떠 있는 Canvas를 숨기지 않게 한다.
  // 로딩 화면이 필요한 곳은 같은 로딩 마크업을 fallback으로 덮어 전환 사이 빈 화면을 막는다.
  return (
    <>
      <UiClickSound />
      <BrowserTab />
      {hasLeftEntry && <Suspense fallback={null}><EscapeMenu /></Suspense>}
      {(showPlanetBackground || showSharedPlanet) && <Suspense fallback={null}><PlanetBackground /></Suspense>}
      {currentScene === "ENTRY" ? scene : <Suspense fallback={<LoadingOverlay />}>{scene}</Suspense>}
      {currentScene === "PLANET_SELECT" && (
        <Suspense fallback={<LoadingOverlay entered />}>
          <PlanetSelectScreen active={currentScene === "PLANET_SELECT"} />
        </Suspense>
      )}
      {currentScene === "SESSION_SELECT" && <Suspense fallback={<LoadingOverlay />}><LoadingScreen lobby /></Suspense>}
      {showNetwork && <Suspense fallback={null}><NetworkManager sceneName={currentScene} /></Suspense>}
      {showSharedPlanet && (
        // 선택 화면에서 이미 받아 둔 경우가 대부분이며, 새로고침 복귀처럼 아직 준비 전일 때만 로딩 화면을 덮는다
        <Suspense fallback={resourcesReady ? null : <LoadingOverlay />}>
          <PlanetGameplayOverlay />
        </Suspense>
      )}
      <PlanetReturnOverlay />
      {/* Visibility per scene, loading and death state is decided inside MobileControls. */}
      {hasLeftEntry && <Suspense fallback={null}><MobileControls /></Suspense>}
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

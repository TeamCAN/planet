import { lazy, Suspense, useEffect, useLayoutEffect, type ReactNode } from "react"
import { useAuthStateListener } from "@/features/accounts/auth/hooks/useAuthStateListener";
import { useSettingsSync } from '@/features/accounts/settings/hooks/useSettingsSync';
import EntryScreen from "@/scenes/EntryScreen";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import LoadingOverlay from "@/features/ui/components/LoadingOverlay";
import { UiClickSound } from "@/features/audio/UiClickSound";
import BrowserTab from '@/features/ui/components/BrowserTab';
import { useAuthStore } from '@/features/accounts/auth/stores/useAuthStore';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';
import { mobileProfileForScene } from '@/features/ui/mobileLayout';
import PlanetReturnOverlay from '@/scenes/PlanetReturnOverlay';
import { useHasLeftEntry } from '@/scenes/hooks/useHasLeftEntry';
import { useEntryUiStore } from '@/scenes/stores/useEntryUiStore';
import { networkManager, planetBackground, planetGameplayOverlay, planetSelectScreen } from '@/scenes/lobbyModules';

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
  // Entry에서 숨겨지는 UI는 Entry를 처음 벗어날 때 로드
  const hasLeftEntry = useHasLeftEntry();
  const resourcesReady = useEntryUiStore((state) => state.resourcesReady);
  const isAdminPage = window.location.pathname === '/admin';

  useEffect(() => {
    if (!isAdminPage) return;
    const html = document.documentElement;
    html.classList.add('admin-page-open');
    return () => html.classList.remove('admin-page-open');
  }, [isAdminPage]);

  if (isAdminPage) {
    const AdminPage = lazy(() => import('@/features/admin/AdminPage'));
    return <Suspense fallback={<LoadingOverlay />}><AdminPage /></Suspense>;
  }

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

  // 인증 완료 전 복원된 게임 장면의 실행 방지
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
  } else if (currentScene === "PLANET" || currentScene === "EMBER_PLANET") {
    // 상주 로비 Canvas에서 행성 게임 실행
    scene = null;
  } else {
    scene = <GameCanvas key={currentScene} />;
  }

  const showNetwork = currentScene !== "ENTRY";
  const showLobbyScene =
    currentScene === "PLANET_SELECT" || currentScene === "SESSION_SELECT";
  // Entry는 이미지 UI만 사용하고 행성 선택·게임 사이에서 Canvas 공유
  const showPlanetBackground = showLobbyScene;
  const showSharedPlanet = currentScene === "PLANET" || currentScene === "EMBER_PLANET";

  // 지연 로드 경계를 분리해 Canvas를 유지하고 전환 중 빈 화면 방지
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
        // 새로고침 복귀 등 리소스 준비 전 경로에 로딩 화면 표시
        <Suspense fallback={resourcesReady ? null : <LoadingOverlay />}>
          <PlanetGameplayOverlay />
        </Suspense>
      )}
      <PlanetReturnOverlay />
      {/* 장면·로딩·사망 상태에 따른 표시 여부는 MobileControls 내부에서 결정 */}
      {hasLeftEntry && <Suspense fallback={null}><MobileControls /></Suspense>}
    </>
  );
}

export default App

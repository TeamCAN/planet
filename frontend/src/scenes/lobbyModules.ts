import { createElement, lazy, useState, type ComponentProps, type ComponentType } from 'react';
import { markLoading } from '@/global/utils/loadingMetrics';
import type { NetworkManager } from '@/features/network/NetworkManager';

/**
 * 미리 받아 둘 수 있는 지연 로드 컴포넌트.
 * React.lazy는 모듈을 이미 받았어도 첫 렌더에서 한 번 일시 중단되고, 동기 렌더에서는
 * fallback을 띄운 뒤 최소 300ms 뒤에 내용을 공개한다. 미리 받은 경우에는 모듈을 바로 렌더한다.
 */
function preloadable<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<{ default: ComponentType<P> }> | null = null;
  const preload = () => pending ??= load().then(
    (module) => { loaded = module.default; return module; },
    (error: unknown) => { pending = null; throw error; },
  );
  const Lazy = lazy(preload) as unknown as ComponentType<P>;
  function Preloadable(props: P) {
    // 첫 렌더에서 고른 형태를 유지해 로드가 끝난 뒤 다시 마운트되지 않게 한다
    const [Component] = useState<ComponentType<P>>(() => loaded ?? Lazy);
    return createElement(Component, props);
  }
  return { Component: Preloadable, preload };
}

// 행성 선택·게임 화면 코드는 3D 런타임(three, R3F, Rapier)을 포함하므로 첫 화면 번들에서 분리한다.
export const planetBackground = preloadable(() => import('@/scenes/PlanetBackground'));
export const planetSelectScreen = preloadable(() => import('@/scenes/PlanetSelectScreen'));
export const planetGameplayOverlay = preloadable(() => import('@/scenes/PlanetGameplayOverlay'));
export const networkManager = preloadable<ComponentProps<typeof NetworkManager>>(() => import('@/features/network/NetworkManager')
  .then((module) => ({ default: module.NetworkManager })));

let lobbyModulesLoad: Promise<void> | null = null;

/** 선택 화면·네트워크·착륙 직후 HUD 코드를 받아 둔다. 여러 번 불러도 한 번만 받는다. */
export function preloadLobbyModules(): Promise<void> {
  return lobbyModulesLoad ??= Promise.all([planetBackground.preload(), planetSelectScreen.preload(), planetGameplayOverlay.preload(), networkManager.preload()])
    .then(() => markLoading('lobby-modules-loaded'), (error: unknown) => {
      lobbyModulesLoad = null;
      throw error;
    });
}

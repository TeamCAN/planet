import EmberScoreboard from "@/features/ui/components/EmberScoreboard";
import { useEffect, useState } from "react"
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { useProgress } from "@react-three/drei";
import AuthManager from "@/features/accounts/auth/components/authManager";
import { DebugHudManager } from "@/features/ui/components/DebugHudManager";
import LoadingScreen from "@/features/ui/components/LoadingScreen";
import SnowballScoreboard from "@/features/snowball/SnowballScoreboard";
import KillFeed from "@/features/killFeed/components/KillFeed";
import { PlayerDeathOverlayHost } from "@/scenes/PlayerDeathOverlayHost";
import { WeatherScreenOverlay } from "@/features/weather";
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { SnowHud } from '@/features/ui/components/SnowHud';
import { PlanetControlsHint } from '@/features/ui/components/PlanetControlsHint';
import { PlanetUiModeSwitch } from '@/features/ui/components/PlanetUiModeSwitch';
import PlayerCompass from '@/features/ui/components/PlayerCompass';
import { useSpawnStore } from '@/features/spawn/stores/useSpawnStore';
import { useEntryUiStore } from '@/scenes/stores/useEntryUiStore';
import { usePlanetReturnStore } from '@/scenes/stores/usePlanetReturnStore';

// 상주 로비 Canvas 위에서 진행되는 Snow 게임 화면의 HUD와 로딩 오버레이
export default function PlanetGameplayOverlay() {
  const currentScene = useSceneStore(state => state.currentScene);
  const isSnow = currentScene === 'PLANET';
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
        {isSnow && <SnowballScoreboard />}
        {currentScene === "EMBER_PLANET" && <EmberScoreboard />}
        <PlayerCompass />
        {isSnow && <SnowHud />}
        {(isSnow || currentScene === "EMBER_PLANET") && <KillFeed />}
        {isSnow && <PlanetControlsHint />}
        <PlanetUiModeSwitch />
        {isSnow && <WeatherScreenOverlay />}
      </div>
      <AuthManager />
      <DebugHudManager />
      <PlayerDeathOverlayHost currentScene={isSnow ? 'PLANET' : 'EMBER_PLANET'} />
    </>
  );
}

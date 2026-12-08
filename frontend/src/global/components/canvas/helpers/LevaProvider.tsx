import { useEffect } from 'react';
import { folder, Leva, useControls } from 'leva';
import { useDebugCameraLeva } from '@/global/hooks/leva/useDebugCameraLeva';
import { SCENES } from '@/scenes/SceneManager';
import { useSnowballLeva } from '@/global/hooks/leva/useSnowballLeva';
import { useSceneMonitorLeva } from '@/global/hooks/leva/useSceneMonitorLeva';
import { usePlayerDeathLeva } from '@/global/hooks/leva/usePlayerDeathLeva';
import { useTimeLeva } from '@/global/hooks/leva/useTimeLeva';
import { useAudioLeva } from '@/global/hooks/leva/useAudioLeva';
import { useToonRenderingLeva } from '@/global/hooks/leva/useToonRenderingLeva';
import { useSnowImpactHillLeva } from '@/global/hooks/leva/useSnowImpactHillLeva';
import { useWeaponRecoilLeva } from '@/global/hooks/leva/useWeaponRecoilLeva';
import { useWeatherLeva } from '@/global/hooks/leva/useWeatherLeva';
import { useItemLeva } from '@/global/hooks/leva/useItemLeva';
import { useSnowballDummyLeva } from '@/global/hooks/leva/useSnowballDummyLeva';
import { useHitFeelLeva } from '@/global/hooks/leva/useHitFeelLeva';
import { useEnemyBalanceLeva } from '@/global/hooks/leva/useEnemyBalanceLeva';
import { useAugmentLeva } from '@/global/hooks/leva/useAugmentLeva';
import { useGameplayTestLeva } from '@/global/hooks/leva/useGameplayTestLeva';
import { usePlayerTeleportLeva } from '@/global/hooks/leva/usePlayerTeleportLeva';
import { useSessionBotsLeva } from '@/global/hooks/leva/useSessionBotsLeva';
import { useGrenadeLeva } from '@/global/hooks/leva/useGrenadeLeva';
import { useLevaRuntimeStore } from '@/global/stores/useLevaRuntimeStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { useDevelopmentMode } from '@/features/ui/hooks/useDevelopmentMode';

const HIDDEN_LEVA_SCENES = new Set(['ENTRY', 'PLANET_SELECT']);

export default function LevaProvider() {
  const currentScene = useSceneStore((state) => state.currentScene);
  const developmentMode = useDevelopmentMode();
  const hidden = HIDDEN_LEVA_SCENES.has(currentScene) || !developmentMode;

  return (
    <>
      <DebugCameraControls />
      <SceneMonitorControls />
      <RuntimeControls />
      <SnowballControls />
      <PlayerDeathControls />
      <TimeControls />
      <AudioControls />
      <ToonRenderingControls />
      <SnowImpactHillControls />
      <WeatherControls />
      <WeaponRecoilControls />
      <GrenadeControls />
      <HitFeelControls />
      <ItemControls />
      <SnowballDummyControls />
      <EnemyBalanceControls />
      <AugmentControls />
      <GameplayTestControls />
      <MultiplayerTestControls />
      <Leva hidden={hidden} collapsed />
    </>
  );
}

function GameplayTestControls() {
  useGameplayTestLeva();
  return null;
}

function MultiplayerTestControls() {
  usePlayerTeleportLeva();
  useSessionBotsLeva();
  return null;
}

function GrenadeControls() {
  useGrenadeLeva();
  return null;
}

function ItemControls() {
  useItemLeva();
  return null;
}

function AugmentControls() {
  useAugmentLeva();
  return null;
}

function EnemyBalanceControls() {
  useEnemyBalanceLeva();
  return null;
}

function SnowballDummyControls() {
  useSnowballDummyLeva();
  return null;
}

function DebugCameraControls() {
  const { isDebugCameraActive, showCulling, showCullingBounds } = useDebugCameraLeva();

  useEffect(() => {
    useLevaRuntimeStore.setState({
      debugCamera: isDebugCameraActive,
      showCulling,
      showCullingBounds,
    });
  }, [isDebugCameraActive, showCulling, showCullingBounds]);
  return null;
}

function SceneMonitorControls() {
  const { isSceneMonitorActive } = useSceneMonitorLeva();

  useEffect(() => {
    useLevaRuntimeStore.setState({ sceneMonitor: isSceneMonitorActive });
  }, [isSceneMonitorActive]);
  return null;
}

function RuntimeControls() {
  const currentScene = useSceneStore((state) => state.currentScene);
  const [{ collider }, setRuntimeControls] = useControls(() => ({
    Runtime: folder({
      scene: {
        options: Object.keys(SCENES),
        value: currentScene,
        transient: false,
        onChange: (scene: string) => {
          if (useSceneStore.getState().currentScene !== scene) useSceneStore.getState().setCurrentScene(scene);
        },
      },
      collider: false,
    }, { collapsed: true }),
  }));

  useEffect(() => {
    setRuntimeControls({ scene: currentScene });
  }, [currentScene, setRuntimeControls]);

  useEffect(() => {
    useLevaRuntimeStore.setState({ collider });
  }, [collider]);
  return null;
}

function SnowballControls() {
  useSnowballLeva();
  return null;
}

function PlayerDeathControls() {
  usePlayerDeathLeva();
  return null;
}

function TimeControls() {
  useTimeLeva();
  return null;
}

function AudioControls() {
  useAudioLeva();
  return null;
}

function ToonRenderingControls() {
  useToonRenderingLeva();
  return null;
}

function SnowImpactHillControls() {
  useSnowImpactHillLeva();
  return null;
}

function WeaponRecoilControls() {
  useWeaponRecoilLeva();
  return null;
}

function HitFeelControls() {
  useHitFeelLeva();
  return null;
}

function WeatherControls() {
  useWeatherLeva();
  return null;
}

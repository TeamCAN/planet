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
import { useHitFeelLeva } from '@/global/hooks/leva/useHitFeelLeva';
import { useLevaRuntimeStore } from '@/global/stores/useLevaRuntimeStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { usePlanetUiModeStore } from '@/features/ui/stores/usePlanetUiModeStore';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';

const HIDDEN_LEVA_SCENES = new Set(['ENTRY', 'PLANET_SELECT']);

export default function LevaProvider() {
  const currentScene = useSceneStore((state) => state.currentScene);
  const planetUiMode = usePlanetUiModeStore((state) => state.mode);
  // On phones the panel covers the touch controls, so it only shows in the explicit development mode.
  const hidden = HIDDEN_LEVA_SCENES.has(currentScene)
    || (currentScene === 'PLANET' && planetUiMode === 'game')
    || (isMobileBrowser() && planetUiMode !== 'development');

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
      <HitFeelControls />
      <ItemControls />
      <Leva hidden={hidden} />
    </>
  );
}

function ItemControls() {
  useItemLeva();
  return null;
}

function DebugCameraControls() {
  const { isDebugCameraActive, showCulling } = useDebugCameraLeva();

  useEffect(() => {
    useLevaRuntimeStore.setState({
      debugCamera: isDebugCameraActive,
      showCulling,
    });
  }, [isDebugCameraActive, showCulling]);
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

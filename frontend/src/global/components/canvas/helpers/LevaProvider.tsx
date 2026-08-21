import { useEffect } from 'react';
import { Leva, useControls } from 'leva';
import { useDebugCameraLeva } from '@/global/hooks/leva/useDebugCameraLeva';
import { usePostprocessingLeva } from '@/global/hooks/leva/usePostprocessingLeva';
import { useSceneManagerLeva } from '@/global/hooks/leva/useSceneManagerLeva';
import { useSnowballLeva } from '@/global/hooks/leva/useSnowballLeva';
import { useSceneMonitorLeva } from '@/global/hooks/leva/useSceneMonitorLeva';
import { usePlayerDeathLeva } from '@/global/hooks/leva/usePlayerDeathLeva';
import { useTimeLeva } from '@/global/hooks/leva/useTimeLeva';
import { useAudioLeva } from '@/global/hooks/leva/useAudioLeva';
import { useToonRenderingLeva } from '@/global/hooks/leva/useToonRenderingLeva';
import { useSnowImpactHillLeva } from '@/global/hooks/leva/useSnowImpactHillLeva';
import { useWeaponRecoilLeva } from '@/global/hooks/leva/useWeaponRecoilLeva';
import { useLevaRuntimeStore } from '@/global/stores/useLevaRuntimeStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';

const HIDDEN_LEVA_SCENES = new Set(['ENTRY', 'PLANET_SELECT']);

export default function LevaProvider() {
  const currentScene = useSceneStore((state) => state.currentScene);

  return (
    <>
      <DebugCameraControls />
      <SceneMonitorControls />
      <PostprocessingControls />
      <SceneManagerControls />
      <ColliderControls />
      <SnowballControls />
      <PlayerDeathControls />
      <TimeControls />
      <AudioControls />
      <ToonRenderingControls />
      <SnowImpactHillControls />
      <WeaponRecoilControls />
      <Leva hidden={HIDDEN_LEVA_SCENES.has(currentScene)} />
    </>
  );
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

function PostprocessingControls() {
  const { isPostprocessingActive } = usePostprocessingLeva();

  useEffect(() => {
    useLevaRuntimeStore.setState({ postprocessing: isPostprocessingActive });
  }, [isPostprocessingActive]);
  return null;
}

function SceneManagerControls() {
  useSceneManagerLeva();
  return null;
}

function ColliderControls() {
  const { collider } = useControls({ collider: false });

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

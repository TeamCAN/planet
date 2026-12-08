import EmberScoreboard from "@/features/ui/components/EmberScoreboard";
import { Canvas } from "@react-three/fiber"
import { Suspense, useLayoutEffect } from "react"
import { renderSettings, keyboardControlMap } from "@/global/constants";
import { KeyboardControls } from "@react-three/drei";
import { SceneManager } from "@/scenes/SceneManager";
import DebugCameraRenderer from "@/features/camera/DebugCameraRenderer";
import BasicCameraRenderer from "@/features/camera/BasicCameraRenderer";
import PostProcessingManager from "@/features/graphic/postprocessing/PostProcessingManager";
import GraphicsRuntimeBridge from '@/features/graphic/settings/GraphicsRuntimeBridge';
import AuthManager from "@/features/accounts/auth/components/authManager";
import { DebugHudManager } from "@/features/ui/components/DebugHudManager";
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
import { createWebGPURenderer } from "@/features/graphic/renderer/createWebGPURenderer";
import { WeatherScreenOverlay } from "@/features/weather";
import GpuPreparationProvider from '@/features/graphic/gpuPreparation/GpuPreparationProvider';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { SnowHud } from '@/features/ui/components/SnowHud';
import { PlanetControlsHint } from '@/features/ui/components/PlanetControlsHint';
import { PlanetUiModeSwitch } from '@/features/ui/components/PlanetUiModeSwitch';
import { useDevelopmentMode } from '@/features/ui/hooks/useDevelopmentMode';
import PlayerCompass from '@/features/ui/components/PlayerCompass';
import { useSpawnStore } from '@/features/spawn/stores/useSpawnStore';

// 상주 로비 Canvas를 쓰지 않는 장면(Ember·테스트 장면)의 전용 Canvas
export default function GameCanvas() {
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
                    <ShaderCompileTracker prepareGameplay />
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
        {currentScene === "EMBER_PLANET" && <EmberScoreboard />}
        {(currentScene === "PLANET" || currentScene === "EMBER_PLANET") && <PlayerCompass />}
        {currentScene === "PLANET" && <SnowHud />}
        {(currentScene === "PLANET" || currentScene === "EMBER_PLANET") && <KillFeed />}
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

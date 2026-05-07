import { Canvas } from "@react-three/fiber"
import { Suspense, useContext, useEffect } from "react"
import { renderSettings, keyboardControlMap } from "@/global/constants";
import { KeyboardControls } from "@react-three/drei";
import { SceneManager } from "@/scenes/SceneManager";
import { useAuthStateListener } from "@/features/accounts/auth/hooks/useAuthStateListener";
import DebugCameraRenderer from "@/features/camera/DebugCameraRenderer";
import BasicCameraRenderer from "@/features/camera/BasicCameraRenderer";
import PostProcessingManager from "@/features/graphic/postprocessing/PostprocessingManager";
import AuthManager from "@/features/accounts/auth/components/authManager";
import { NetworkManager } from "@/features/network/NetworkManager";
import EntryScreen from "@/scenes/EntryScreen";
import { useGamePhaseStore } from "@/scenes/stores/useGamePhaseStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import LoadingScreen from "@/features/ui/components/LoadingScreen";
import { LevaContext } from "@/global/components/canvas/helpers/LevaProvider";
import { PhysicsWrapper } from "@/global/components/PhysicsWrapper";

function GameCanvas() {
  const leva = useContext(LevaContext);

  return (
    <>
      <KeyboardControls map={keyboardControlMap}>
        <Canvas
          gl={{ antialias: renderSettings.antialiasing, powerPreference: renderSettings.powerPreference }}
          shadows={renderSettings.shadowMapType}
          linear={true}
          flat={true}
          style={{ width: "100vw", height: "100vh", display: "block" }}
          resize={{ scroll: false }}
        >
          <Suspense>
            <PostProcessingManager mode={"snowy"} />
            <PhysicsWrapper>
              {leva.debugCamera ? <DebugCameraRenderer /> : <BasicCameraRenderer />}
              <SceneManager current={leva.currentSceneName} />
            </PhysicsWrapper>
          </Suspense>
        </Canvas>
      </KeyboardControls>
      <LoadingScreen />
      <AuthManager />
      <NetworkManager />
    </>
  );
}

function App() {
  useAuthStateListener();

  // 나중에 EntryScreen을 씬으로 취급해 SceneManager로 관리하도록 변경

  const phase = useGamePhaseStore((state) => state.phase);
  const setCurrentScene = useSceneStore((state) => state.setCurrentScene);

  useEffect(() => {
    if (phase === "playing") {
      setCurrentScene("PLANET");
    }
  }, [phase, setCurrentScene]);

  if (phase === "entry") {
    return <EntryScreen />;
  }

  return <GameCanvas />;
}

export default App

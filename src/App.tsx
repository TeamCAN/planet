import { Canvas } from "@react-three/fiber"
import { Suspense, useContext } from "react"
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
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import LoadingScreen from "@/features/ui/components/LoadingScreen";
import { LevaContext } from "@/global/components/canvas/helpers/LevaContext";
import { PhysicsWrapper } from "@/global/components/PhysicsWrapper";
import SceneMonitor from "@/global/components/canvas/helpers/SceneMonitor";
import { CSMProvider } from "@/features/shadow/CSMProvider";
import SnowballScoreboard from "@/features/snowball/SnowballScoreboard";

function GameCanvas() {
  const leva = useContext(LevaContext);
  const currentScene = useSceneStore((state) => state.currentScene);

  return (
    <>
      <KeyboardControls map={keyboardControlMap}>
        <Canvas
          gl={{
            antialias: renderSettings.antialiasing,
            powerPreference: renderSettings.powerPreference,
          }}
          shadows={renderSettings.shadowMapType}
          linear={leva.postprocessing ? false : true}
          flat={leva.postprocessing ? false : true}
          style={{ width: "100vw", height: "100vh", display: "block" }}
          resize={{ scroll: false }}
        >
          {leva.sceneMonitor && <SceneMonitor />}
          <Suspense>
            {leva.postprocessing && <PostProcessingManager mode={"snowy"} />}
            <PhysicsWrapper>
              {leva.debugCamera ? <DebugCameraRenderer /> : <BasicCameraRenderer />}
              <CSMProvider lightIntensity={1.5} />
              <SceneManager current={currentScene} />
            </PhysicsWrapper>
          </Suspense>
        </Canvas>
      </KeyboardControls>
      {currentScene === "PLANET" && <SnowballScoreboard />}
      <LoadingScreen />
      <AuthManager />
      <NetworkManager />
    </>
  );
}

function App() {
  useAuthStateListener();
  const currentScene = useSceneStore((state) => state.currentScene);

  if (currentScene === "ENTRY") {
    return <EntryScreen />;
  }

  return <GameCanvas />;
}

export default App

import { Canvas } from "@react-three/fiber"
import { Suspense, createContext, useEffect } from "react"
import { renderSettings, keyboardControlMap } from "@/global/constants";
import { KeyboardControls } from "@react-three/drei";
import { SceneManager } from "@/scenes/SceneManager";
import { useAuthStateListener } from "@/features/accounts/auth/hooks/useAuthStateListener";
import { useControls } from "leva";
import DebugCameraRenderer from "@/features/camera/DebugCameraRenderer";
import BasicCameraRenderer from "@/features/camera/BasicCameraRenderer";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import PostProcessingManager from "@/features/graphic/postprocessing/PostprocessingManager";
import AuthManager from "@/features/accounts/auth/components/authManager";
import EntryScreen from "@/scenes/EntryScreen";
import { useGamePhaseStore } from "@/features/ui/stores/useGamePhaseStore";
import { useSceneStore } from "@/features/ui/stores/useSceneStore";

const LevaContext = createContext(null);

function GameCanvas() {
  const currentScene = useSceneStore((state) => state.currentScene);
  const { debugCamera } = useControls({ debugCamera: false });
  const setIsDebugCamera = useCameraStore((state) => state.setIsDebugCamera);

  setIsDebugCamera(debugCamera);

  return (
    <LevaContext.Provider value={null}>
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
            {debugCamera ? <DebugCameraRenderer /> : <BasicCameraRenderer />}
            <SceneManager current={currentScene} />
          </Suspense>
        </Canvas>
      </KeyboardControls>
      <AuthManager />
    </LevaContext.Provider>
  );
}

function App() {
  useAuthStateListener();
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

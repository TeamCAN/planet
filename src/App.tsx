import { Canvas } from "@react-three/fiber"
import { Suspense, createContext } from "react"
import { renderSettings, keyboardControlMap } from "@/global/constants";
import { KeyboardControls } from "@react-three/drei";
import { SceneManager } from "@/scenes/SceneManager";
import { useAuthStateListener } from "@/features/accounts/auth/hooks/useAuthStateListener";
import { useControls } from "leva";
import DebugCameraRenderer from "@/features/camera/DebugCameraRenderer";
import BasicCameraRenderer from "@/features/camera/BasicCameraRenderer";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import PostProcessingManager from "@/features/graphic/postprocessing/PostprocessingManager";

import type { SceneKey } from "@/scenes/SceneManager";

const LevaContext = createContext(null);

function App() {
  useAuthStateListener();
  const currentSceneName: SceneKey = "SNOW";
  const currentMapType = "snowy"; // 나중에 Scene Name으로 통합

  const { debugCamera } = useControls({ debugCamera: false });
  const setIsDebugCamera = useCameraStore((state) => state.setIsDebugCamera);

  setIsDebugCamera(debugCamera);

  return (
    <>
      <KeyboardControls map={ keyboardControlMap }>

        <Canvas gl = {{antialias: renderSettings.antialiasing, powerPreference: renderSettings.powerPreference}}
                shadows = { renderSettings.shadowMapType } linear = {true} flat = {true}
                style = {{ width: "100vw", height: "100vh", display: "block" }}
                resize={{ scroll:false }}
                >
            <Suspense>
              <PostProcessingManager mode={"snowy"} />
              {debugCamera ? <DebugCameraRenderer /> : <BasicCameraRenderer />}
              <SceneManager current={currentSceneName} />
            </Suspense>
        </Canvas>
      </KeyboardControls>
    </>
  )
}

export default App

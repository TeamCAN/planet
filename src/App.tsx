import { Canvas } from "@react-three/fiber"
import { Suspense, useContext } from "react"
import { renderSettings, keyboardControlMap } from "@/global/constants";
import { KeyboardControls } from "@react-three/drei";
import { SceneManager } from "@/scenes/SceneManager";
import { useAuthStateListener } from "@/features/accounts/auth/hooks/useAuthStateListener";
import DebugCameraRenderer from "@/features/camera/DebugCameraRenderer";
import BasicCameraRenderer from "@/features/camera/BasicCameraRenderer";
import PostProcessingManager from "@/features/graphic/postprocessing/PostProcessingManager";
import { LevaContext } from "@/global/components/canvas/helpers/LevaProvider";

function App() {
  useAuthStateListener();
  const currentSceneName = "PLANET";
  const currentMapType = "snowy"; // 나중에 Scene Name으로 통합

  const leva = useContext(LevaContext);

  return (
    <>
      <KeyboardControls map={keyboardControlMap}>
        <Canvas gl={{ antialias: renderSettings.antialiasing, powerPreference: renderSettings.powerPreference }}
          shadows={renderSettings.shadowMapType} linear={true} flat={true}
          style={{ width: "100vw", height: "100vh", display: "block" }}
          resize={{ scroll: false }}
          >
          <Suspense>
            <PostProcessingManager mode={currentMapType} />
            {leva.debugCamera ? <DebugCameraRenderer /> : <BasicCameraRenderer />}
            <SceneManager current={currentSceneName} />
          </Suspense>
        </Canvas>
      </KeyboardControls>
    </>
  )
}

export default App
import { Canvas } from "@react-three/fiber"
import { Suspense } from "react"
import { renderSettings, keyboardControlMap } from "@/global/constants";
import { KeyboardControls } from "@react-three/drei";
import { SceneManager } from "@/scenes/SceneManager";
import { useAuthStateListener } from "@/features/accounts/auth/hooks/useAuthStateListener";
function App() {
  useAuthStateListener();
  const currentSceneName = "UI_TEST";

  return (
    <>
    
      <KeyboardControls map={keyboardControlMap}>

        <Canvas gl={{ antialias: renderSettings.antialiasing, powerPreference: renderSettings.powerPreference }}
          shadows={renderSettings.shadowMapType} linear={true} flat={true}
          style={{ width: "100vw", height: "100vh", display: "block" }}
          resize={{ scroll: false }}
        >
          <Suspense>
            <SceneManager current={currentSceneName} />
          </Suspense>
        </Canvas>
      </KeyboardControls>
      
    </>
  )
}

export default App
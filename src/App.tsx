import { Canvas } from "@react-three/fiber"
import { Suspense } from "react"
import { renderSettings, keyboardControlMap } from "@/global/constants";
import { KeyboardControls } from "@react-three/drei";
import { SceneManager } from "@/scenes/SceneManager";
import { Hud } from "@/features/ui/hud";
import type { MapMode } from "@/features/ui/components/minimap";

function App() {
  const currentSceneName = "PLANET";

  // Determine map mode based on scene
  // Use 'spherical' for planet-based scenes, 'flat' for test/flat scenes
  const getMapMode = (sceneName: string): MapMode => {
    if (sceneName.toLowerCase().includes('planet')) {
      return 'spherical';
    }
    return 'flat';
  };

  const mapMode = getMapMode(currentSceneName);

  return (
    <>
      <KeyboardControls map={ keyboardControlMap }>

        <Canvas gl = {{antialias: renderSettings.antialiasing, powerPreference: renderSettings.powerPreference}}
                shadows = { renderSettings.shadowMapType } linear = {true} flat = {true}
                style = {{ width: "100vw", height: "100vh", display: "block" }}
                resize={{ scroll:false }}
                >
          <Suspense>
            <SceneManager current={currentSceneName} />
          </Suspense>
        </Canvas>
      </KeyboardControls>
      <Hud mapMode={mapMode} />
    </>
  )
}

export default App

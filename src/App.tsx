import Game from "@/views/game/Game"
import { Canvas } from "@react-three/fiber"
import { Suspense } from "react"
import Physics from "@/common/components/Physics"
import { physicsSettings } from "./common/defs/physicsSettings"

function App() {

  return (
    <>
      <Canvas gl = {{antialias: false, powerPreference: "high-performance"}} 
              shadows = {"basic"} linear = {true} flat = {true}
              style = {{ width: "100vw", height: "100vh", display: "block" }}
              resize={{ scroll:false }}
              camera={{ position: [0, 5, 10], fov: 60 }}
      >
        <Suspense>
          <Physics timeStep={physicsSettings.timestep} gravity={{x:0, y:physicsSettings.gravity, z:0}}>
            <Game />
          </Physics>
        </Suspense>
      </Canvas>
    </>
  )
}

export default App

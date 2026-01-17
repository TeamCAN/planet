import Game from "@/views/game/Game"
import { Canvas } from "@react-three/fiber"
import { Suspense } from "react"

function App() {

  return (
    <>
      <Canvas gl = {{antialias: false, powerPreference: "high-performance"}}
              shadows = {"basic"} linear = {true} flat = {true}
              style = {{ width: "100vw", height: "100vh", display: "block" }}
              resize={{ scroll:false }}
              camera={{ position: [0, 5, 10], fov: 90}}
      >
        <Suspense>
          <Game />
        </Suspense>
      </Canvas>
    </>
  )
}

export default App

import { Canvas } from "@react-three/fiber"
import { Suspense } from "react"
import { renderSettings, keyboardControlMap } from "@/global/constants";
import { KeyboardControls } from "@react-three/drei";
import { SceneManager } from "@/scenes/SceneManager";
import { NetworkManager } from "@/features/network/NetworkManager";
import { useAuthStateListener } from "@/features/accounts/auth/hooks/useAuthStateListener";
import AuthManager from "@/features/accounts/auth/components/authManager";
import ChatTestUI from "@/features/social/chat/components/chatTestUI";
import FriendTestUI from "@/features/social/friends/components/friendTestUI";
function App() {
  useAuthStateListener();
  const currentSceneName = "NAMETAG_TEST";

  return (
    <>
    <NetworkManager />
    <AuthManager />
    <ChatTestUI />
    <FriendTestUI />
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
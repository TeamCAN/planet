import PlayerRenderer from "@/features/player/PlayerRenderer";
import RemotePlayersRenderer from "@/features/player/RemotePlayersRenderer";
import SphereRenderer from "@/global/components/canvas/models/SphereRenderer";
import { Physics } from "@react-three/rapier";
import WorldTick from "@/global/lifecycles/WorldTick";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/global/constants";
import { useHelper } from "@react-three/drei";
import { useRef } from "react";
import * as THREE from "three";
import AuthManager from "@/features/accounts/auth/components/authManager";
import { NetworkManager } from "@/features/network/NetworkManager";
import ChatTestUI from "@/features/social/chat/components/chatTestUI";
import FriendTestUI from "@/features/social/friends/components/friendTestUI";
import { Html } from "@react-three/drei";

// Combines auth, networking, chat, and friends UI in one scene for end-to-end manual testing.
export default function IntegratedTestScene() {
  const lightRef = useRef(null!);
  useHelper(lightRef, THREE.DirectionalLightHelper, 1);

  return (
    <>
      <Html>
        <NetworkManager />
        <AuthManager />
        <ChatTestUI />
        <FriendTestUI />
      </Html>
      <Physics gravity={[0, 0, 0]} interpolate={true}>
        <SphericalGravitySystem gravityStrength={9.81} />
        <WorldTick />
        <NetworkTick />

        <PlayerRenderer position={[0, planetSettings.radius + 10, 0]} />

        <RemotePlayersRenderer />

        <SphereRenderer radius={planetSettings.radius} />

        <directionalLight ref={lightRef} position={[50, 100, 50]} intensity={2} castShadow />
        <ambientLight color={"white"} intensity={3} />
      </Physics>
    </>
  );
}

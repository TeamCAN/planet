import PlayerRenderer from "@/features/player/PlayerRenderer";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import BasicCameraRenderer from "@/features/camera/BasicCameraRenderer";
import SphereRenderer from "@/global/components/canvas/models/SphereRenderer";
import { Physics } from "@react-three/rapier";
import WorldTick from "@/global/lifecycles/WorldTick";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/global/constants";
import { useHelper } from "@react-three/drei";
import { useRef } from "react";
import * as THREE from "three";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { useRemoteSnowballStore } from "@/features/snowball/stores/useRemoteSnowballStore";
import RemoteSnowballRenderer from "@/features/snowball/RemoteSnowballRenderer";
import AuthManager from "@/features/accounts/auth/components/authManager";
import { NetworkManager } from "@/features/network/NetworkManager";
import ChatTestUI from "@/features/social/chat/components/chatTestUI";
import FriendTestUI from "@/features/social/friends/components/friendTestUI";
import { Html } from "@react-three/drei";

export default function IntegratedTestScene() {
  const lightRef = useRef(null!);
  useHelper(lightRef, THREE.DirectionalLightHelper, 1);

  const remotePlayers = useRemotePlayerStore((state) => state.remotePlayers);
  const remoteSnowballs = useRemoteSnowballStore((state) => state.snowballs);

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
        <BasicCameraRenderer />

        <PlayerRenderer position={[0, planetSettings.radius + 10, 0]} />

        {Object.entries(remotePlayers).map(([peerId, transform]) => (
          <RemotePlayerRenderer
            key={peerId}
            peerId={peerId}
            position={transform.position}
            rotation={transform.rotation}
          />
        ))}

        {Object.values(remoteSnowballs).map((snowball) => (
          <RemoteSnowballRenderer
            key={snowball.ownerPeerId}
            snowball={snowball}
          />
        ))}

        <SphereRenderer radius={planetSettings.radius} />

        <directionalLight ref={lightRef} position={[50, 100, 50]} intensity={2} castShadow />
        <ambientLight color={"white"} intensity={3} />
      </Physics>
    </>
  );
}

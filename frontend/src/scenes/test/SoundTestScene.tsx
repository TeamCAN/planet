import { Text } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { SoundObject } from "@/features/audio/SoundObject";
import type { SoundName } from "@/features/audio/soundCatalog";

const moveDirection = new THREE.Vector3();

function SoundCameraControls() {
  const { camera, gl } = useThree();
  const keys = useRef(new Set<string>());

  useEffect(() => {
    const pressedKeys = keys.current;
    camera.position.set(0, 3, 12);
    camera.rotation.set(0, 0, 0);
    camera.lookAt(0, 1, 0);

    const keyDown = (event: KeyboardEvent) => keys.current.add(event.code);
    const keyUp = (event: KeyboardEvent) => keys.current.delete(event.code);
    const mouseMove = (event: MouseEvent) => {
      if (document.pointerLockElement !== gl.domElement) return;
      camera.rotation.order = "YXZ";
      camera.rotation.y -= event.movementX * 0.002;
      camera.rotation.x = THREE.MathUtils.clamp(
        camera.rotation.x - event.movementY * 0.002,
        -Math.PI / 2,
        Math.PI / 2,
      );
    };
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("mousemove", mouseMove);
    return () => {
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("mousemove", mouseMove);
      pressedKeys.clear();
    };
  }, [camera, gl]);

  useFrame((_, delta) => {
    const pressed = keys.current;
    moveDirection.set(
      Number(pressed.has("KeyD")) - Number(pressed.has("KeyA")),
      Number(pressed.has("KeyE")) - Number(pressed.has("KeyQ")),
      Number(pressed.has("KeyS")) - Number(pressed.has("KeyW")),
    );
    if (moveDirection.lengthSq() === 0) return;
    const speed = pressed.has("ShiftLeft") || pressed.has("ShiftRight") ? 14 : 6;
    moveDirection.normalize().multiplyScalar(speed * delta).applyQuaternion(camera.quaternion);
    camera.position.add(moveDirection);
  });

  return null;
}

function SoundSource({ position, color, label, soundName }: {
  position: [number, number, number];
  color: string;
  label: string;
  soundName: SoundName;
}) {
  return (
    <group position={position}>
      <mesh>
        <sphereGeometry args={[0.75, 32, 32]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.35} />
      </mesh>
      <Text position={[0, 1.25, 0]} fontSize={0.4} color="white" anchorX="center">
        {label}
      </Text>
      <SoundObject soundName={soundName} refDistance={2} maxDistance={30} rolloffFactor={2} />
    </group>
  );
}

// Move the normal/debug camera around the sources to test 3D panning and distance attenuation.
export default function SoundTestScene() {
  return (
    <>
      <color attach="background" args={["#10141c"]} />
      <ambientLight intensity={0.8} />
      <directionalLight position={[5, 8, 5]} intensity={2} />
      <SoundCameraControls />
      <gridHelper args={[40, 40, "#526176", "#27303d"]} />
      <SoundSource position={[-6, 1, 0]} color="#42a5f5" label="LEFT SOUND" soundName="leftSound" />
      <SoundSource position={[6, 1, 0]} color="#ff7043" label="RIGHT SOUND" soundName="rightSound" />
    </>
  );
}

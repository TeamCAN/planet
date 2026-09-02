import { useFrame } from "@react-three/fiber";
import { useWorld } from "koota/react";
import { useRef } from "react";
import * as THREE from "three";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { getAimBlend } from "@/features/camera/cameraInputBuffer";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import { StandardNodeMaterial } from "@/features/graphic/materials/StandardNodeMaterial";
import { useWeaponHudStore } from "@/features/weapon/stores/useWeaponHudStore";
import { getHeldWeaponMuzzleWorldPosition } from "@/features/weapon/weaponMuzzle";

const _muzzlePosition = new THREE.Vector3();
const _bodyPosition = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _hipForward = new THREE.Vector3();
const _aimForward = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _zero = new THREE.Vector3(0, 0, 0);
const _rotationMatrix = new THREE.Matrix4();

export default function PlayerHeldWeaponRenderer() {
  const world = useWorld();
  const groupRef = useRef<THREE.Group>(null);
  const weaponId = useWeaponHudStore((state) => state.weaponId);
  const isAiming = useWeaponHudStore((state) => state.isAiming);

  useFrame(() => {
    const group = groupRef.current;
    if (!group) return;
    const camera = useCameraStore.getState().basicCameraRef;

    let visible = false;
    const aimBlend = getAimBlend();
    world.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
      getHeldWeaponMuzzleWorldPosition(character, camera, isAiming, _muzzlePosition);
      _up.copy(character.up).normalize();
      if (camera) {
        camera.getWorldDirection(_aimForward).normalize();
        _hipForward.copy(_aimForward).projectOnPlane(_up).normalize();
      } else {
        _aimForward.copy(character.planarForward).projectOnPlane(_up).normalize();
        _hipForward.copy(_aimForward);
      }
      if (_hipForward.lengthSq() < 0.000001) _hipForward.copy(character.planarForward).projectOnPlane(_up).normalize();
      if (_hipForward.lengthSq() < 0.000001) _hipForward.set(0, 0, -1).projectOnPlane(_up).normalize();
      if (_aimForward.lengthSq() < 0.000001) _aimForward.copy(_hipForward);
      _forward.copy(_hipForward).lerp(_aimForward, aimBlend).normalize();
      _right.crossVectors(_forward, _up).normalize();

      _bodyPosition.copy(_muzzlePosition).addScaledVector(_forward, -0.48);
      group.position.copy(_bodyPosition);
      _rotationMatrix.lookAt(_forward, _zero, _up);
      group.quaternion.setFromRotationMatrix(_rotationMatrix);
      visible = true;
    });

    group.visible = visible;
  }, 2);

  const isPistol = weaponId === "PISTOL";
  const isGrenade = weaponId === "GRENADE";

  return (
    <group ref={groupRef}>
      {isGrenade ? (
        <>
          <mesh position={[0, -0.02, 0.12]} scale={[0.28, 0.32, 0.28]} castShadow>
            <sphereGeometry args={[1, 18, 12]} />
            <StandardNodeMaterial color="#293136" roughness={0.65} metalness={0.12} />
          </mesh>
          <mesh position={[0, 0.27, 0.12]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <torusGeometry args={[0.16, 0.018, 8, 18]} />
            <StandardNodeMaterial color="#c6b06d" roughness={0.42} metalness={0.45} />
          </mesh>
        </>
      ) : (
        <>
          <mesh position={[0, 0, 0.12]} scale={isPistol ? [0.16, 0.14, 0.5] : [0.2, 0.16, 0.78]} castShadow>
            <boxGeometry args={[1, 1, 1]} />
            <StandardNodeMaterial color={isPistol ? "#2c3238" : "#303737"} roughness={0.7} metalness={0.25} />
          </mesh>
          <mesh position={[0, -0.18, -0.06]} scale={isPistol ? [0.11, 0.26, 0.16] : [0.14, 0.32, 0.2]} castShadow>
            <boxGeometry args={[1, 1, 1]} />
            <StandardNodeMaterial color="#1c2024" roughness={0.82} metalness={0.18} />
          </mesh>
          {!isPistol && (
            <mesh position={[0, 0.08, -0.2]} scale={[0.18, 0.08, 0.38]} castShadow>
              <boxGeometry args={[1, 1, 1]} />
              <StandardNodeMaterial color="#181b1f" roughness={0.74} metalness={0.2} />
            </mesh>
          )}
          <mesh position={[0, 0, 0.58]} rotation={[Math.PI / 2, 0, 0]} scale={isPistol ? 0.68 : 1} castShadow>
            <cylinderGeometry args={[0.04, 0.052, 0.48, 16]} />
            <StandardNodeMaterial color="#151719" roughness={0.42} metalness={0.6} />
          </mesh>
          <mesh position={[0, 0, 0.84]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.055, 0.055, 0.06, 16]} />
            <meshBasicMaterial color="#ffb46f" />
          </mesh>
        </>
      )}
    </group>
  );
}

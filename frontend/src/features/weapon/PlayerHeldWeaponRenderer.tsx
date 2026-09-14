import { FRAME_PRIORITY } from "@/global/framePriorities";
import { useFrame } from "@react-three/fiber";
import { useWorld } from "koota/react";
import { useRef } from "react";
import * as THREE from "three";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { HeldWeaponModel } from "@/features/weapon/HeldWeaponModel";
import { useWeaponHudStore } from "@/features/weapon/stores/useWeaponHudStore";
import { getHeldWeaponMuzzleWorldPosition } from "@/features/weapon/weaponMuzzle";

const _muzzlePosition = new THREE.Vector3();
const _bodyPosition = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _up = new THREE.Vector3();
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

    let visible = false;
    world.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
      getHeldWeaponMuzzleWorldPosition(character, isAiming, _muzzlePosition);
      _up.copy(character.up).normalize();
      _forward.copy(character.aimForward).normalize();
      if (_forward.lengthSq() < 0.000001) _forward.copy(character.planarForward).projectOnPlane(_up).normalize();
      if (_forward.lengthSq() < 0.000001) _forward.set(0, 0, -1).projectOnPlane(_up).normalize();

      // Both firearm models end at local z = 0.84 + 0.03 (muzzle cap).
      _bodyPosition.copy(_muzzlePosition).addScaledVector(_forward, -0.87);
      group.position.copy(_bodyPosition);
      _rotationMatrix.lookAt(_forward, _zero, _up);
      group.quaternion.setFromRotationMatrix(_rotationMatrix);
      visible = true;
    });

    group.visible = visible;
  }, FRAME_PRIORITY.heldWeapon);

  return (
    <group ref={groupRef}>
      <HeldWeaponModel weaponId={weaponId} />
    </group>
  );
}

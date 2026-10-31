import { isCpuFrameProfilerActive } from '@/global/utils/cpuFrameProfiler';
import { markPoseStage } from '@/global/utils/poseTelemetry';
import { FRAME_PRIORITY } from "@/global/framePriorities";
import { useFrame } from "@react-three/fiber";
import { useWorld } from "koota/react";
import { useRef } from "react";
import * as THREE from "three";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { HeldWeaponModel } from "@/features/weapon/HeldWeaponModel";
import { WEAPON_ORDER } from './weaponDefs';
import { useProgressionStore } from "@/features/progression/useProgressionStore";
import { useWeaponHudStore } from "@/features/weapon/stores/useWeaponHudStore";
import {
  getHeldWeaponForward,
  getHeldWeaponMuzzleWorldPosition,
  HELD_WEAPON_MUZZLE_LENGTH,
} from "@/features/weapon/weaponMuzzle";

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
  const secondaryWeaponId = useProgressionStore((state) => state.snapshot.stats.secondaryWeapon);

  useFrame(() => {
    const group = groupRef.current;
    if (!group) return;

    let visible = false;
    world.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
      getHeldWeaponMuzzleWorldPosition(character, isAiming, _muzzlePosition);
      _up.copy(character.up).normalize();
      getHeldWeaponForward(character, _forward);

      _bodyPosition.copy(_muzzlePosition).addScaledVector(_forward, -HELD_WEAPON_MUZZLE_LENGTH);
      group.position.copy(_bodyPosition);
      _rotationMatrix.lookAt(_forward, _zero, _up);
      group.quaternion.setFromRotationMatrix(_rotationMatrix);
      if (isCpuFrameProfilerActive()) markPoseStage('muzzle', 'weapon', [..._muzzlePosition.toArray(), ..._forward.toArray()]);
      visible = true;
    });

    group.visible = visible;
  }, FRAME_PRIORITY.heldWeapon);

  return (
    <group ref={groupRef} userData={{ excludeFromRearView: true }}>
      {WEAPON_ORDER.map(id => <group key={id} visible={id === weaponId} userData={{ prepareForGameplay: true }}>
        <HeldWeaponModel weaponId={id} secondaryWeaponId={secondaryWeaponId} />
      </group>)}
    </group>
  );
}

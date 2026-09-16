import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useWorld } from "koota/react";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { SnowFlurryEmitter } from "@/features/effects/SnowFlurryEmitter";

const _targetPos = new THREE.Vector3();
const _worldQuat = new THREE.Quaternion();

export default function PlayerMovementVFX({ enabled = true }: { enabled?: boolean }) {
  const kootaWorld = useWorld();
  const anchorRef = useRef<THREE.Group>(null!);

  const isDecelerating = useSnowballStore(state => state.isDecelerating);

  const snowEmitter = useMemo(() => new SnowFlurryEmitter(), []);
  useEffect(() => () => snowEmitter.dispose(), [snowEmitter]);

  useFrame((_, delta) => {
    if (!anchorRef.current) return;

    kootaWorld.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
      const pos = ctrl.visualPosition;
      anchorRef.current.position.set(pos.x, pos.y, pos.z);

      if (ctrl.planarForward.lengthSq() > 0.001) {
        _targetPos.copy(pos).add(ctrl.planarForward);
        anchorRef.current.up.copy(ctrl.up);
        anchorRef.current.lookAt(_targetPos);
      }
    });

    anchorRef.current.getWorldQuaternion(_worldQuat);
    snowEmitter.update(delta, enabled && isDecelerating, anchorRef.current.position, _worldQuat);
  });

  return (
    <>
      <group ref={anchorRef} />

      {/* frustumCulled=false: positions are mutated in-place every frame without ever
          recomputing the geometry's bounding sphere, so the default culling check would
          use the stale (parked, off-screen) bounds from mount and hide these permanently */}
      <points geometry={snowEmitter.geometry} material={snowEmitter.material} frustumCulled={false} />
    </>
  );
}

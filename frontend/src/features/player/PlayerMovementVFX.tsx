import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useWorld } from "koota/react";
import { Trail } from "@react-three/drei";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { playerMovementVFXSettings } from "@/features/effects/constants";
import { SnowFlurryEmitter } from "@/features/effects/SnowFlurryEmitter";

const _targetPos = new THREE.Vector3();
const _worldQuat = new THREE.Quaternion();

// Blue speed-trail (drei's classic MeshLine-based Trail — plain WebGL, no Node materials)
// while accelerating, plus a hand-rolled white snow-flurry Points burst (SnowFlurryEmitter)
// while braking. Both are anchored to a group that tracks the player's world position/facing
// each frame (mirrors the nametag's lookAt logic in PlayerRenderer, since the capsule mesh
// itself never rotates to face movement direction).
export default function PlayerMovementVFX() {
  const kootaWorld = useWorld();
  const anchorRef = useRef<THREE.Group>(null!);
  const trailTargetRef = useRef<THREE.Object3D>(null!);

  const isAccelerating = useSnowballStore(state => state.isAccelerating);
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
    snowEmitter.update(delta, isDecelerating, anchorRef.current.position, _worldQuat);
  });

  return (
    <>
      <group ref={anchorRef}>
        <object3D ref={trailTargetRef} position={[0, 0.3, 0.5]} />
      </group>

      {isAccelerating && (
        <Trail
          target={trailTargetRef}
          color={playerMovementVFXSettings.accelTrail.color}
          width={playerMovementVFXSettings.accelTrail.width}
          length={playerMovementVFXSettings.accelTrail.length}
          decay={playerMovementVFXSettings.accelTrail.decay}
          attenuation={(t) => t * t}
        />
      )}

      {/* frustumCulled=false: positions are mutated in-place every frame without ever
          recomputing the geometry's bounding sphere, so the default culling check would
          use the stale (parked, off-screen) bounds from mount and hide these permanently */}
      <points geometry={snowEmitter.geometry} material={snowEmitter.material} frustumCulled={false} />
    </>
  );
}

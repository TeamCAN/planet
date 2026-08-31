import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { useWorld } from "koota/react";
import * as THREE from "three";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { ThrowableRef } from "@/core/traits/ThrowableRef";
import { computeGrenadeThrowKinematics } from "@/features/weapon/utils/computeGrenadeThrowKinematics";
import { predictGrenadeTrajectory, type GrenadeTrajectoryPrediction } from "@/features/weapon/utils/predictGrenadeTrajectory";
import { WEAPON_DEFS } from "@/features/weapon/weaponDefs";

const MAX_PREVIEW_POINTS = 80;
const _throwPosition = new THREE.Vector3();
const _throwVelocity = new THREE.Vector3();
const _throwKinematics = { position: _throwPosition, velocity: _throwVelocity };
const _prediction: GrenadeTrajectoryPrediction = { points: [], impactPosition: null };
const _circleNormal = new THREE.Vector3();
const _circleUp = new THREE.Vector3(0, 0, 1);

export function GrenadeTrajectoryPreview() {
  const world = useWorld();
  const { world: rapierWorld } = useRapier();
  const camera = useThree((state) => state.camera);
  const lineRef = useRef<THREE.Line>(null);
  const impactRef = useRef<THREE.Mesh>(null);

  const geometry = useMemo(() => {
    const positions = new Float32Array(MAX_PREVIEW_POINTS * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setDrawRange(0, 0);
    return geo;
  }, []);
  const lineMaterial = useMemo(
    () => new THREE.LineBasicMaterial({ color: "#ffbd7d", transparent: true, opacity: 0.82, depthWrite: false }),
    [],
  );
  const lineObject = useMemo(() => new THREE.Line(geometry, lineMaterial), [geometry, lineMaterial]);

  useEffect(() => () => {
    geometry.dispose();
    lineMaterial.dispose();
  }, [geometry, lineMaterial]);

  useFrame(() => {
    const line = lineRef.current;
    const impact = impactRef.current;
    if (!line || !impact) return;

    let visible = false;
    world.query(IsPlayer, CharacterRef, ThrowableRef).updateEach(([, character, throwable]) => {
      if (!throwable.isCooking) return;

      const def = WEAPON_DEFS.GRENADE;
      computeGrenadeThrowKinematics(character, camera, def, _throwKinematics);
      predictGrenadeTrajectory({
        position: _throwPosition,
        velocity: _throwVelocity,
        rapierWorld,
        ignoredRigidBody: character.rigidBody,
      }, _prediction);

      const attribute = geometry.getAttribute("position") as THREE.BufferAttribute;
      const count = Math.min(_prediction.points.length, MAX_PREVIEW_POINTS);
      for (let i = 0; i < count; i += 1) {
        const point = _prediction.points[i];
        attribute.setXYZ(i, point.x, point.y, point.z);
      }
      attribute.needsUpdate = true;
      geometry.setDrawRange(0, count);

      const hasImpact = Boolean(_prediction.impactPosition);
      impact.visible = hasImpact;
      if (_prediction.impactPosition) {
        _circleNormal.copy(_prediction.impactPosition).normalize();
        impact.position.copy(_prediction.impactPosition).addScaledVector(_circleNormal, 0.04);
        impact.quaternion.setFromUnitVectors(_circleUp, _circleNormal);
        impact.scale.setScalar(def.explosionRadius);
      }

      visible = count > 1;
    });

    line.visible = visible;
    if (!visible) {
      geometry.setDrawRange(0, 0);
      impact.visible = false;
    }
  });

  return (
    <>
      <primitive ref={lineRef} object={lineObject} frustumCulled={false} />
      <mesh ref={impactRef} visible={false} rotation={[0, 0, 0]} frustumCulled={false}>
        <circleGeometry args={[1, 48]} />
        <meshBasicMaterial color="#ff6f55" transparent opacity={0.2} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </>
  );
}

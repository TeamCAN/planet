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
const IMPACT_RING_POINTS = 48;
const TRAJECTORY_POINT_RADIUS = 0.055;
const TRAJECTORY_POINT_MIN_SCALE = 0.55;
const IMPACT_RING_POINT_RADIUS = 0.075;
const _throwPosition = new THREE.Vector3();
const _throwVelocity = new THREE.Vector3();
const _throwKinematics = { position: _throwPosition, velocity: _throwVelocity };
const _prediction: GrenadeTrajectoryPrediction = { points: [], impactPosition: null };
const _circleNormal = new THREE.Vector3();
const _ringTangent = new THREE.Vector3();
const _ringBitangent = new THREE.Vector3();
const _ringReference = new THREE.Vector3(0, 1, 0);

export function GrenadeTrajectoryPreview() {
  const world = useWorld();
  const { world: rapierWorld } = useRapier();
  const camera = useThree((state) => state.camera);
  const pointRefs = useRef<(THREE.Mesh | null)[]>([]);
  const impactRingRefs = useRef<(THREE.Mesh | null)[]>([]);

  const pointGeometry = useMemo(
    () => new THREE.SphereGeometry(TRAJECTORY_POINT_RADIUS, 8, 6),
    [],
  );
  const pointMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ color: "#ffbd7d", transparent: true, opacity: 0.75, depthWrite: false }),
    [],
  );
  const impactRingGeometry = useMemo(
    () => new THREE.SphereGeometry(IMPACT_RING_POINT_RADIUS, 8, 6),
    [],
  );
  const impactRingMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ color: "#ff6f55", transparent: true, opacity: 0.35, depthWrite: false }),
    [],
  );

  useEffect(() => () => {
    pointGeometry.dispose();
    pointMaterial.dispose();
    impactRingGeometry.dispose();
    impactRingMaterial.dispose();
  }, [impactRingGeometry, impactRingMaterial, pointGeometry, pointMaterial]);

  useFrame(() => {
    let visible = false;
    let visiblePointCount = 0;
    let visibleImpactRing = false;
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

      const count = Math.min(_prediction.points.length, MAX_PREVIEW_POINTS);
      for (let i = 0; i < count; i += 1) {
        const pointMesh = pointRefs.current[i];
        if (!pointMesh) continue;
        const point = _prediction.points[i];
        const scale = THREE.MathUtils.lerp(1, TRAJECTORY_POINT_MIN_SCALE, i / Math.max(1, count - 1));
        pointMesh.position.copy(point);
        pointMesh.scale.setScalar(scale);
        pointMesh.visible = count > 1;
      }
      visiblePointCount = count > 1 ? count : 0;

      if (_prediction.impactPosition) {
        _circleNormal.copy(_prediction.impactPosition).normalize();
        _ringTangent.crossVectors(_ringReference, _circleNormal);
        if (_ringTangent.lengthSq() < 0.000001) _ringTangent.set(1, 0, 0).cross(_circleNormal);
        _ringTangent.normalize();
        _ringBitangent.crossVectors(_circleNormal, _ringTangent).normalize();

        for (let i = 0; i < IMPACT_RING_POINTS; i += 1) {
          const ringMesh = impactRingRefs.current[i];
          if (!ringMesh) continue;
          const angle = (i / IMPACT_RING_POINTS) * Math.PI * 2;
          ringMesh.position.copy(_prediction.impactPosition)
            .addScaledVector(_circleNormal, 0.04)
            .addScaledVector(_ringTangent, Math.cos(angle) * def.explosionRadius)
            .addScaledVector(_ringBitangent, Math.sin(angle) * def.explosionRadius);
          ringMesh.visible = true;
        }
        visibleImpactRing = true;
      }

      visible = count > 1;
    });

    for (let i = visiblePointCount; i < MAX_PREVIEW_POINTS; i += 1) {
      const pointMesh = pointRefs.current[i];
      if (pointMesh) pointMesh.visible = false;
    }

    if (!visibleImpactRing || !visible) {
      for (let i = 0; i < IMPACT_RING_POINTS; i += 1) {
        const ringMesh = impactRingRefs.current[i];
        if (ringMesh) ringMesh.visible = false;
      }
    }
  });

  return (
    <>
      {Array.from({ length: MAX_PREVIEW_POINTS }, (_, index) => (
        <mesh
          key={index}
          ref={(node) => { pointRefs.current[index] = node; }}
          geometry={pointGeometry}
          material={pointMaterial}
          visible={false}
          frustumCulled={false}
        />
      ))}
      {Array.from({ length: IMPACT_RING_POINTS }, (_, index) => (
        <mesh
          key={`impact-${index}`}
          ref={(node) => { impactRingRefs.current[index] = node; }}
          geometry={impactRingGeometry}
          material={impactRingMaterial}
          visible={false}
          frustumCulled={false}
        />
      ))}
    </>
  );
}

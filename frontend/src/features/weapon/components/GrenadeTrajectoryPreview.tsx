import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { useWorld } from "koota/react";
import * as THREE from "three";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { ThrowableRef } from "@/core/traits/ThrowableRef";
import { computeGrenadeThrowKinematics } from "@/features/weapon/utils/computeGrenadeThrowKinematics";
import { type GrenadeTrajectoryPrediction } from "@/features/weapon/utils/predictGrenadeTrajectory";
import { TrajectoryPreviewCache } from '../utils/trajectoryPreviewCache';
import { WEAPON_DEFS } from "@/features/weapon/weaponDefs";

const MAX_PREVIEW_POINTS = 80;
const IMPACT_RING_POINTS = 48;
const TRAJECTORY_POINT_RADIUS = 0.055;
const TRAJECTORY_POINT_MIN_SCALE = 0.55;
const IMPACT_RING_POINT_RADIUS = 0.075;
const _throwPosition = new THREE.Vector3();
const _throwVelocity = new THREE.Vector3();
const _throwKinematics = { position: _throwPosition, velocity: _throwVelocity };
const _circleNormal = new THREE.Vector3();
const _ringTangent = new THREE.Vector3();
const _ringBitangent = new THREE.Vector3();
const _ringReference = new THREE.Vector3(0, 1, 0);
const _ringPointPosition = new THREE.Vector3();
const _instanceMatrix = new THREE.Matrix4();
const _instanceRotation = new THREE.Quaternion();
const _instanceScale = new THREE.Vector3();

export function GrenadeTrajectoryPreview() {
  const world = useWorld();
  const { world: rapierWorld } = useRapier();
  const pointsRef = useRef<THREE.InstancedMesh>(null);
  const impactRingRef = useRef<THREE.InstancedMesh>(null);
  const predictionCache = useMemo(() => new TrajectoryPreviewCache(), []);
  const prediction = useMemo<GrenadeTrajectoryPrediction>(() => ({ points: [], impactPosition: null }), []);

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
    const points = pointsRef.current;
    const impactRing = impactRingRef.current;
    if (!points || !impactRing) return;

    let visible = false;
    let visiblePointCount = 0;
    let visibleImpactRing = false;
    let cooking = false;
    let updated = false;
    world.query(IsPlayer, CharacterRef, ThrowableRef).updateEach(([, character, throwable]) => {
      if (!throwable.isCooking) return;
      cooking = true;

      const def = WEAPON_DEFS.GRENADE;
      computeGrenadeThrowKinematics(character, def, _throwKinematics);
      const changed = predictionCache.update({
        position: _throwPosition,
        velocity: _throwVelocity,
        rapierWorld,
        ignoredRigidBody: character.rigidBody,
      }, prediction, performance.now());
      if (!changed) {
        visiblePointCount = points.count;
        visibleImpactRing = impactRing.visible;
        visible = points.visible;
        return;
      }
      updated = true;

      const count = Math.min(prediction.points.length, MAX_PREVIEW_POINTS);
      for (let i = 0; i < count; i += 1) {
        const point = prediction.points[i];
        const scale = THREE.MathUtils.lerp(1, TRAJECTORY_POINT_MIN_SCALE, i / Math.max(1, count - 1));
        _instanceScale.setScalar(scale);
        _instanceMatrix.compose(point, _instanceRotation, _instanceScale);
        points.setMatrixAt(i, _instanceMatrix);
      }
      visiblePointCount = count > 1 ? count : 0;

      if (prediction.impactPosition) {
        _circleNormal.copy(prediction.impactPosition).normalize();
        _ringTangent.crossVectors(_ringReference, _circleNormal);
        if (_ringTangent.lengthSq() < 0.000001) _ringTangent.set(1, 0, 0).cross(_circleNormal);
        _ringTangent.normalize();
        _ringBitangent.crossVectors(_circleNormal, _ringTangent).normalize();

        for (let i = 0; i < IMPACT_RING_POINTS; i += 1) {
          const angle = (i / IMPACT_RING_POINTS) * Math.PI * 2;
          _ringPointPosition.copy(prediction.impactPosition)
            .addScaledVector(_circleNormal, 0.04)
            .addScaledVector(_ringTangent, Math.cos(angle) * def.explosionRadius)
            .addScaledVector(_ringBitangent, Math.sin(angle) * def.explosionRadius);
          _instanceMatrix.compose(_ringPointPosition, _instanceRotation, _instanceScale.setScalar(1));
          impactRing.setMatrixAt(i, _instanceMatrix);
        }
        visibleImpactRing = true;
      }

      visible = count > 1;
    });
    if (!cooking) predictionCache.invalidate();

    points.count = visiblePointCount;
    points.visible = visiblePointCount > 0;
    if (updated && visiblePointCount > 0) points.instanceMatrix.needsUpdate = true;
    impactRing.count = visibleImpactRing && visible ? IMPACT_RING_POINTS : 0;
    impactRing.visible = visibleImpactRing && visible;
    if (updated && visibleImpactRing && visible) impactRing.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh
        ref={pointsRef}
        userData={{ prepareForGameplay: true }}
        args={[pointGeometry, pointMaterial, MAX_PREVIEW_POINTS]}
        visible={false}
        frustumCulled={false}
      />
      <instancedMesh
        ref={impactRingRef}
        userData={{ prepareForGameplay: true }}
        args={[impactRingGeometry, impactRingMaterial, IMPACT_RING_POINTS]}
        visible={false}
        frustumCulled={false}
      />
    </>
  );
}

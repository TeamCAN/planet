import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { getHitFeelSettings, HIT_FEEL_DECAL_LIMIT } from "./hitFeelSettings";
import { useWeaponFxStore, FIRE_FX_LIMIT, IMPACT_FX_LIMIT } from "./stores/useWeaponFxStore";
import { liveLaserBeam } from "./liveLaserBeam";

const LASER_BEAM_MAX_LENGTH = 120;
const REMOTE_LASER_BEAM_MS = 75;

// Allocate GPU resources once. Animation never publishes React state or mounts meshes.
function createBatch(geometry: THREE.BufferGeometry, capacity: number, opacity = 1) {
  const material = new THREE.MeshBasicMaterial({ color: "white", transparent: true,
    opacity, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // Allocate instance colors before the first render, avoiding a shader variant on first fire.
  mesh.setColorAt(0, new THREE.Color("white"));
  mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  return mesh;
}

export default function WeaponFireFxRenderer() {
  const pool = useMemo(() => ({
    // 발사마다의 궤적에 이어지는 레이저 광선 하나를 더한다.
    tracers: createBatch(new THREE.CylinderGeometry(0.035, 0.01, 1, 8), FIRE_FX_LIMIT + 1),
    cores: createBatch(new THREE.SphereGeometry(1, 12, 12), FIRE_FX_LIMIT + IMPACT_FX_LIMIT),
    particles: createBatch(new THREE.BoxGeometry(1, 1, 1), IMPACT_FX_LIMIT * 26),
    rings: createBatch(new THREE.RingGeometry(0.2, 0.28, 28), IMPACT_FX_LIMIT, 0.68),
    decals: createBatch(new THREE.RingGeometry(0.18, 0.25, 18), HIT_FEEL_DECAL_LIMIT, 0.62),
    transform: new THREE.Object3D(), direction: new THREE.Vector3(), origin: new THREE.Vector3(),
    normal: new THREE.Vector3(), color: new THREE.Color(), up: new THREE.Vector3(0, 1, 0),
    forward: new THREE.Vector3(0, 0, 1),
  }), []);
  const poolRef = useRef(pool);
  useEffect(() => () => {
    for (const mesh of [pool.tracers, pool.cores, pool.particles, pool.rings, pool.decals]) {
      mesh.dispose(); mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose();
    }
  }, [pool]);

  useFrame(({ camera }) => {
    const pool = poolRef.current;
    const now = performance.now();
    useWeaponFxStore.getState().drainExpired(now);
    const { fires, impacts, decals } = useWeaponFxStore.getState();
    const { transform: object, direction, origin, normal, color } = pool;
    const batches = [pool.tracers, pool.cores, pool.particles, pool.rings, pool.decals];
    for (const mesh of batches) mesh.count = 0;
    if (fires.length === 0 && impacts.length === 0 && decals.length === 0 && now >= liveLaserBeam.until) return;
    const put = (mesh: THREE.InstancedMesh, tint: string) => {
      object.updateMatrix();
      mesh.setMatrixAt(mesh.count, object.matrix);
      mesh.setColorAt(mesh.count++, color.set(tint));
    };
    for (const fire of fires) {
      const age = Math.max(0, now - fire.receivedAt);
      const fade = Math.max(0, 1 - age / 140);
      const source = fire.muzzleOrigin ?? fire.origin;
      origin.set(source.x, source.y, source.z);
      direction.set(fire.direction.x, fire.direction.y, fire.direction.z).normalize();
      // 레이저는 날아가는 탄이 아니라 총구에서 맞은 곳까지 이어지는 광선이다.
      const beam = fire.weaponId === "PISTOL" && fire.secondary === "LASER";
      // 내 레이저는 아래의 이어지는 광선 하나로 그린다. 남의 레이저는 가장 최근 발사만 남겨 겹쳐 보이지 않게 한다.
      if (beam && (!fire.remote || age > REMOTE_LASER_BEAM_MS)) continue;
      let length = beam ? LASER_BEAM_MAX_LENGTH : fire.weaponId === "PISTOL" ? 28 : 20;
      if (fire.tracerTarget) {
        direction.set(fire.tracerTarget.x, fire.tracerTarget.y, fire.tracerTarget.z).sub(origin);
        length = beam ? direction.length() : Math.min(length, direction.length()); direction.normalize();
      }
      object.position.copy(origin).addScaledVector(direction, length / 2);
      object.quaternion.setFromUnitVectors(pool.up, direction);
      const width = beam ? 1.4 : fade;
      object.scale.set(width, length, width);
      put(pool.tracers, beam ? "#6cf2ff" : fire.remote ? "#7cf3ff" : "#ffbd7d");
      object.position.copy(origin); object.scale.setScalar(0.22 * Math.max(0, 1 - age / 50));
      put(pool.cores, fire.remote ? "#b7f8ff" : "#ffd1a1");
    }
    if (now < liveLaserBeam.until) {
      direction.copy(liveLaserBeam.target).sub(liveLaserBeam.origin);
      const length = direction.length();
      if (length > 0.01) {
        object.position.copy(liveLaserBeam.origin).addScaledVector(direction.normalize(), length / 2);
        object.quaternion.setFromUnitVectors(pool.up, direction);
        const width = (1.5 + Math.sin(now * 0.05) * 0.2) * liveLaserBeam.width;
        object.scale.set(width, length, width);
        // 과열로 굵어질수록 붉게 달아오른다.
        put(pool.tracers, liveLaserBeam.width > 1.05 ? "#ff8a6c" : "#6cf2ff");
      }
    }
    for (const impact of impacts) {
      const age = Math.max(0, now - impact.receivedAt);
      const t = Math.min(1, age / getHitFeelSettings(impact.weaponId).impactMs);
      const fade = 1 - t, burst = Math.max(0, 1 - age / 70);
      const tint = impact.critical ? "#fff7cf" : "#ffd39a";
      origin.set(impact.position.x, impact.position.y, impact.position.z);
      object.position.copy(origin); object.quaternion.identity();
      object.scale.setScalar(((impact.critical ? 0.58 : 0.38) + burst * 0.36) * 0.3 * fade);
      put(pool.cores, tint);
      object.scale.setScalar((impact.critical ? 0.8 : 0.56) + t * (impact.critical ? 2.4 : 1.55));
      object.scale.multiplyScalar(Math.sqrt(fade));
      put(pool.rings, impact.kind === "target" ? "#ffffff" : "#ffbd7d");
      const distance = (impact.weaponId === "PISTOL" ? 1.02 : 0.72) * (0.25 + t);
      for (let i = 0; i < 7; i++) {
        const seed = impact.id.charCodeAt(i % impact.id.length) || 0;
        const angle = i / 7 * Math.PI * 2 + seed * 0.015;
        object.position.copy(origin).add(direction.set(Math.cos(angle) * distance, Math.sin(angle) * distance, (i % 3 - 1) * 0.08));
        object.rotation.set(0, 0, angle); object.scale.set((0.08 + burst * 0.08) * fade, 0.3 * fade, 0.08 * fade);
        put(pool.particles, tint);
      }
      if (impact.kind === "target") {
        object.position.copy(origin); object.rotation.set(0, 0, 0);
        object.scale.setScalar((0.4 + (1 - burst) * 2.8) * burst);
        put(pool.particles, "#fff5cf");
        for (let i = 0; i < 18; i++) {
          const y = 1 - 2 * (i + 0.5) / 18, radius = Math.sqrt(1 - y * y), angle = i * 2.39996;
          const spread = 0.3 + (1 - Math.pow(1 - t, 3)) * (impact.weaponId === "PISTOL" ? 4.2 : 3.2);
          object.position.copy(origin).add(direction.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius).multiplyScalar(spread));
          object.rotation.set(i + t * 2, i * 0.7 + t, t * 3);
          object.scale.setScalar((0.35 + i % 4 * 0.14) * (0.7 + t) * fade);
          put(pool.particles, t < 0.2 ? "#fff0bd" : i % 3 === 0 ? "#5b5550" : "#ded9d0");
        }
      }
    }
    for (const decal of decals) {
      const fade = Math.max(0, 1 - (now - decal.receivedAt) / getHitFeelSettings(decal.weaponId).decalMs);
      if (decal.normal) normal.set(decal.normal.x, decal.normal.y, decal.normal.z);
      else camera.getWorldDirection(normal).negate();
      if (normal.lengthSq() < 0.000001) camera.getWorldDirection(normal).negate();
      normal.normalize();
      object.position.set(decal.position.x, decal.position.y, decal.position.z).addScaledVector(normal, 0.015);
      object.quaternion.setFromUnitVectors(pool.forward, normal);
      object.scale.setScalar((decal.weaponId === "PISTOL" ? 0.5 : 0.36) * Math.sqrt(fade));
      put(pool.decals, "#1b120f");
    }
    for (const mesh of batches) {
      if (mesh.count === 0) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
      mesh.instanceColor!.clearUpdateRanges();
      mesh.instanceColor!.addUpdateRange(0, mesh.count * 3);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }, 1);

  return <group dispose={null}>
    <primitive object={pool.tracers} /><primitive object={pool.cores} />
    <primitive object={pool.particles} /><primitive object={pool.rings} /><primitive object={pool.decals} />
  </group>;
}

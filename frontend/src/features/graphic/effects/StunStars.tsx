import { Billboard } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type RefObject } from "react";
import type { RemoteAvatarVisualState } from '@/features/player/remoteAvatarCulling';
import * as THREE from "three";
import { useVFXStore } from "r3f-vfx";
import { getPlayerStunRemainingMs } from "@/features/player/playerStun";
import { STUN_GLOW_PARTICLES, STUN_STAR_PARTICLES } from "@/features/graphic/effects/StunParticleSystems";

const GOLD = "#ffcb19";
const SUNLIGHT = "#ffe36a";
const SHINE = "#fff8ca";

function createStarGeometry() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i += 1) {
    const angle = Math.PI / 2 + i * Math.PI / 5;
    const radius = i % 2 === 0 ? 0.5 : 0.22;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.07,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.022,
    bevelSegments: 2,
  });
  geometry.center();
  return geometry;
}

function createOrbitTube(radiusX: number, radiusZ: number, thickness: number, start = 0, end = Math.PI * 2) {
  const closed = end - start >= Math.PI * 2;
  const points = new THREE.EllipseCurve(0, 0, radiusX, radiusZ, start, end, false, 0)
    .getPoints(64).map((point) => new THREE.Vector3(point.x, 0, point.y));
  if (closed) points.pop();
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), 64, thickness, 5, closed);
}

function OrbitStar({ geometry, index, playerId }: { geometry: THREE.ExtrudeGeometry; index: number; playerId: string }) {
  const groupRef = useRef<THREE.Group>(null);
  const angle = index * Math.PI * 2 / 3;
  const size = index === 0 ? 0.48 : index === 1 ? 0.34 : 0.3;

  useFrame(({ clock }) => {
    const group = groupRef.current;
    if (!group || getPlayerStunRemainingMs(playerId) <= 0) return;
    const time = clock.elapsedTime;
    group.position.y = Math.sin(time * 4.2 + angle) * 0.035;
    group.rotation.z = Math.sin(time * 2.5 + angle) * 0.1;
    group.scale.setScalar(size * (1 + Math.sin(time * 5.6 + angle) * 0.045));
  });

  return (
    <group ref={groupRef} position={[Math.cos(angle) * 0.63, 0, Math.sin(angle) * 0.31]} scale={size}>
      <Billboard>
        <mesh geometry={geometry}>
          <meshStandardMaterial color={SUNLIGHT} emissive={GOLD} emissiveIntensity={0.45} metalness={0.18} roughness={0.32} />
        </mesh>
        <mesh position={[0.12, 0.2, 0.085]}>
          <octahedronGeometry args={[0.055, 0]} />
          <meshBasicMaterial color={SHINE} toneMapped={false} />
        </mesh>
      </Billboard>
    </group>
  );
}

export function StunStars({ playerId, visualStateRef }: { playerId: string; visualStateRef?: RefObject<RemoteAvatarVisualState> }) {
  const rootRef = useRef<THREE.Group>(null);
  const orbitRef = useRef<THREE.Group>(null);
  const appearRef = useRef(0);
  const wasActiveRef = useRef(false);
  const trailTimerRef = useRef(0);
  const headPositionRef = useRef(new THREE.Vector3());
  const trailPositionRef = useRef(new THREE.Vector3());
  const starGeometry = useMemo(() => createStarGeometry(), []);
  const ringCore = useMemo(() => createOrbitTube(0.68, 0.34, 0.01), []);
  const ringGlow = useMemo(() => createOrbitTube(0.68, 0.34, 0.03), []);
  const ringHighlight = useMemo(() => createOrbitTube(0.68, 0.34, 0.014, 0.16, 1.55), []);

  useFrame(({ clock }, delta) => {
    if (visualStateRef && !visualStateRef.current.visible) {
      if (rootRef.current) rootRef.current.visible = false;
      wasActiveRef.current = false;
      appearRef.current = 0;
      trailTimerRef.current = 0;
      return;
    }
    const remaining = getPlayerStunRemainingMs(playerId);
    const active = remaining > 0;
    if (!active && appearRef.current === 0 && !wasActiveRef.current) return;
    appearRef.current = THREE.MathUtils.damp(appearRef.current, active ? 1 : 0, 17, delta);
    if (!active && appearRef.current <= 0.015) appearRef.current = 0;
    if (rootRef.current) {
      rootRef.current.visible = active || appearRef.current > 0.015;
      const fade = Math.min(1, remaining / 180);
      rootRef.current.scale.setScalar(appearRef.current * (active ? fade : 0));
      rootRef.current.position.y = 2.5 + Math.sin(clock.elapsedTime * 3.4) * 0.035;
    }
    if (orbitRef.current && active) {
      orbitRef.current.rotation.y += delta * 2.75;
      orbitRef.current.rotation.z = Math.sin(clock.elapsedTime * 2.2) * 0.055;
    }
    const root = rootRef.current;
    if (active && root) {
      const particles = useVFXStore.getState();
      root.getWorldPosition(headPositionRef.current);
      const head = headPositionRef.current;
      if (!wasActiveRef.current) {
        const starsReady = particles.emit(STUN_STAR_PARTICLES, { x: head.x, y: head.y, z: head.z, count: 9 });
        const glowReady = particles.emit(STUN_GLOW_PARTICLES, { x: head.x, y: head.y, z: head.z, count: 12 });
        wasActiveRef.current = starsReady || glowReady;
      }
      trailTimerRef.current += delta;
      if (trailTimerRef.current >= 0.11 && orbitRef.current) {
        trailTimerRef.current = 0;
        const angle = clock.elapsedTime * 7.8;
        trailPositionRef.current.set(Math.cos(angle) * 0.63, 0.02, Math.sin(angle) * 0.31);
        orbitRef.current.localToWorld(trailPositionRef.current);
        const trail = trailPositionRef.current;
        particles.emit(STUN_GLOW_PARTICLES, { x: trail.x, y: trail.y, z: trail.z, count: 2 });
      }
    } else {
      wasActiveRef.current = false;
      trailTimerRef.current = 0;
    }
  });

  return (
    <group ref={rootRef} position={[0, 2.5, 0]} visible={false}>
      <group ref={orbitRef}>
        <mesh geometry={ringGlow} rotation={[0.18, 0, 0]}>
          <meshBasicMaterial color={GOLD} transparent opacity={0.12} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </mesh>
        <mesh geometry={ringCore} rotation={[0.18, 0, 0]}>
          <meshBasicMaterial color="#dea624" transparent opacity={0.72} toneMapped={false} />
        </mesh>
        <mesh geometry={ringHighlight} rotation={[0.18, 0, 0]}>
          <meshBasicMaterial color={SHINE} transparent opacity={0.86} toneMapped={false} />
        </mesh>
        {[0, 1, 2].map((index) => <OrbitStar key={index} geometry={starGeometry} index={index} playerId={playerId} />)}
      </group>
    </group>
  );
}

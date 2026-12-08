import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { sound } from '@/features/audio/sound';
import { GRENADE_EXPLOSION_FX_LIMIT as CAPACITY, useGrenadeFxStore } from './useGrenadeFxStore';
import { createExplosionRockGeometry, EXPLOSION_PARTICLES, explosionEnvelope,
  FIRE_PARTICLES, SMOKE_PARTICLES, SPARK_PARTICLES } from './explosionParticles';

const UP = new THREE.Vector3(0, 1, 0);
function createGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,240,190,.7)');
  gradient.addColorStop(.22, 'rgba(255,160,55,.35)');
  gradient.addColorStop(.55, 'rgba(255,80,10,.1)');
  gradient.addColorStop(1, 'rgba(255,60,0,0)');
  context.fillStyle = gradient; context.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Persistent pools and one light avoid shader recompiles on each detonation. */
export function GrenadeExplosionFxRenderer() {
  useEffect(() => useGrenadeFxStore.subscribe((state, previous) => {
    for (const explosion of state.explosions) {
      if (previous.explosions.some((item) => item.id === explosion.id)) continue;
      void sound.play(explosion.soundKind, {
        position: explosion.position, volume: 0.85, refDistance: 8, maxDistance: 100,
      });
    }
  }), []);
  const smoke = useRef<THREE.InstancedMesh>(null), rims = useRef<THREE.InstancedMesh>(null);
  const fire = useRef<THREE.InstancedMesh>(null), sparks = useRef<THREE.InstancedMesh>(null);
  const glow = useRef<THREE.InstancedMesh>(null), light = useRef<THREE.PointLight>(null);
  const resources = useMemo(() => ({ rock: createExplosionRockGeometry(), glow: createGlowTexture() }), []);
  const scratch = useMemo(() => ({ dummy: new THREE.Object3D(), color: new THREE.Color(),
    origin: new THREE.Vector3(), offset: new THREE.Vector3(), up: new THREE.Vector3(),
    rotation: new THREE.Quaternion(), seedRotation: new THREE.Quaternion(), particleRotation: new THREE.Quaternion() }), []);
  useLayoutEffect(() => {
    for (const mesh of [smoke.current, rims.current, fire.current, sparks.current, glow.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // Allocate colors before the first shader compilation, including the idle frame.
      if (mesh !== smoke.current) {
        for (let i = 0; i < mesh.instanceMatrix.count; i++) mesh.setColorAt(i, scratch.color.setRGB(0, 0, 0));
        // Keep the default usage: Three's node renderer then synchronizes the
        // internal color buffer version when instanceColor.needsUpdate changes.
      }
    }
    return () => { resources.rock.dispose(); resources.glow.dispose(); };
  }, [resources, scratch]);

  useFrame(({ camera }) => {
    if (!smoke.current || !rims.current || !fire.current || !sparks.current || !glow.current || !light.current) return;
    const now = performance.now();
    useGrenadeFxStore.getState().drainExpired(now);
    const { dummy, color, origin, offset, up, rotation, seedRotation, particleRotation } = scratch;
    let smokeCount = 0, fireCount = 0, sparkCount = 0, glowCount = 0;
    light.current.intensity = 0;
    for (const explosion of useGrenadeFxStore.getState().explosions) {
      const age = Math.max(0, now - explosion.receivedAt) / 1000, scale = explosion.scale;
      origin.set(explosion.position.x, explosion.position.y, explosion.position.z);
      up.copy(origin).normalize();
      if (up.lengthSq() < .5) up.copy(UP);
      rotation.setFromUnitVectors(UP, up);
      let seed = 0;
      for (let i = 0; i < explosion.id.length; i++) seed = (seed * 31 + explosion.id.charCodeAt(i)) | 0;
      seedRotation.setFromAxisAngle(UP, seed * .001);
      rotation.multiply(seedRotation);
      for (let i = 0; i < SMOKE_PARTICLES; i++) {
        const p = EXPLOSION_PARTICLES[i], envelope = explosionEnvelope(age, p.delay, 1.18);
        offset.copy(p.direction).multiplyScalar((.35 + (1 - Math.exp(-age * 5)) * 3.6) * p.speed);
        offset.addScaledVector(UP, age * 1.4);
        dummy.position.copy(offset.applyQuaternion(rotation).multiplyScalar(scale)).add(origin);
        dummy.rotation.set(i * 1.7 + age * p.spin * .3, i * 2.3 + age * .2, i * .9);
        const size = envelope * p.size * 1.65 * scale;
        dummy.scale.set(size, size * (1.05 + i % 3 * .12), size * .92);
        dummy.updateMatrix(); smoke.current.setMatrixAt(smokeCount, dummy.matrix);
        dummy.scale.multiplyScalar(1.085); dummy.updateMatrix();
        rims.current.setMatrixAt(smokeCount, dummy.matrix);
        const heat = Math.pow(Math.max(0, 1 - age / .66), 1.5);
        color.setRGB(4.5, 1.25 + heat, .12).multiplyScalar(heat);
        rims.current.setColorAt(smokeCount++, color);
      }
      for (let i = 0; i < FIRE_PARTICLES; i++) {
        const p = EXPLOSION_PARTICLES[i], envelope = explosionEnvelope(age, p.delay * .5, .52);
        offset.copy(p.direction).multiplyScalar((.2 + (1 - Math.exp(-age * 12)) * 2.6) * p.speed);
        dummy.position.copy(offset.applyQuaternion(rotation).multiplyScalar(scale)).add(origin);
        dummy.rotation.set(i * .8, i * 2, age * p.spin);
        const size = envelope * p.size * 2.2 * scale;
        dummy.scale.set(size, size * .85, size); dummy.updateMatrix();
        fire.current.setMatrixAt(fireCount, dummy.matrix);
        color.setRGB(5, 2.7 * Math.max(.2, 1 - age), .55 * Math.max(0, 1 - age * 3));
        fire.current.setColorAt(fireCount++, color);
      }
      for (let i = 0; i < SPARK_PARTICLES; i++) {
        const p = EXPLOSION_PARTICLES[i], envelope = explosionEnvelope(age, p.delay, .65 + (i % 5) * .1);
        offset.copy(p.direction).multiplyScalar((1 - Math.exp(-age * 2)) * 10 * p.speed);
        offset.addScaledVector(UP, -age * age * 3);
        dummy.position.copy(offset.applyQuaternion(rotation).multiplyScalar(scale)).add(origin);
        dummy.quaternion.copy(rotation).multiply(particleRotation.setFromUnitVectors(UP, p.direction));
        dummy.scale.set(.065 * envelope * scale, (.2 + i % 3 * .13) * envelope * scale, .065 * envelope * scale);
        dummy.updateMatrix(); sparks.current.setMatrixAt(sparkCount, dummy.matrix);
        color.setRGB(5, 1.9, .3).multiplyScalar(.5 + envelope);
        sparks.current.setColorAt(sparkCount++, color);
      }
      const flash = explosionEnvelope(age, 0, .5);
      dummy.position.copy(origin).addScaledVector(up, scale);
      dummy.quaternion.copy(camera.quaternion); dummy.scale.setScalar(flash * 17 * scale);
      dummy.updateMatrix(); glow.current.setMatrixAt(glowCount, dummy.matrix);
      glow.current.setColorAt(glowCount++, color.setRGB(1.8, 1.2, .7).multiplyScalar(flash));
      const intensity = Math.max(0, 1 - age / .48) * 32 * scale;
      if (intensity > light.current.intensity) {
        light.current.intensity = intensity;
        light.current.position.copy(origin).addScaledVector(up, scale);
        light.current.distance = 20 * scale;
      }
    }
    for (const [mesh, count] of [[smoke.current, smokeCount], [rims.current, smokeCount],
      [fire.current, fireCount], [sparks.current, sparkCount], [glow.current, glowCount]] as const) {
      const wasVisible = mesh.count > 0;
      mesh.count = count;
      if (count || wasVisible) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
  });
  return <>
    <instancedMesh name="explosion-smoke" ref={smoke} args={[resources.rock, undefined, CAPACITY * SMOKE_PARTICLES]} count={0} frustumCulled={false}>
      <meshBasicMaterial vertexColors />
    </instancedMesh>
    <instancedMesh name="explosion-rims" ref={rims} args={[resources.rock, undefined, CAPACITY * SMOKE_PARTICLES]} count={0} frustumCulled={false}>
      <meshBasicMaterial side={THREE.BackSide} transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
    </instancedMesh>
    <instancedMesh name="explosion-fire" ref={fire} args={[undefined, undefined, CAPACITY * FIRE_PARTICLES]} count={0} frustumCulled={false}>
      <icosahedronGeometry args={[1, 0]} /><meshBasicMaterial toneMapped={false} />
    </instancedMesh>
    <instancedMesh name="explosion-sparks" ref={sparks} args={[undefined, undefined, CAPACITY * SPARK_PARTICLES]} count={0} frustumCulled={false}>
      <octahedronGeometry args={[1, 0]} /><meshBasicMaterial toneMapped={false} />
    </instancedMesh>
    <instancedMesh name="explosion-glow" ref={glow} args={[undefined, undefined, CAPACITY]} count={0} frustumCulled={false}>
      <planeGeometry /><meshBasicMaterial map={resources.glow} transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
    </instancedMesh>
    <pointLight ref={light} color="#ffac50" intensity={0} distance={20} />
  </>;
}

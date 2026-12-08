import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
import { updateUniformsPartial } from 'core-vfx';
import {
  Appearance,
  Blending,
  EmitterShape,
  Lighting,
  Side,
  VFXParticles,
  useVFXStore,
} from 'r3f-vfx';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { useGraphicsRuntime } from '@/features/graphic/settings/GraphicsRuntimeContext';
import { windUniforms } from '@/features/weather/windUniforms';
import { BiomeId } from '@/features/biome';
import { classifyEmberBiome, sampleEmberElevation } from './emberTerrain';
import { createWatercolorLeafGeometry } from '@/features/planet/objects/foliage/createWatercolorLeafTexture';

const SYSTEM_NAME = 'ember-weather-leaves';
const up = new THREE.Vector3();
const observer = new THREE.Vector3();
const tangentWind = new THREE.Vector3();
const emitter = new THREE.Vector3();
const velocity = new THREE.Vector3();
const emissionDirection = new THREE.Vector3();
const previousVelocity = new THREE.Vector3();
const acceleration = new THREE.Vector3();

export default function EmberLeafWeather({ active = true }: { active?: boolean }) {
  const world = useWorld();
  const geometry = useMemo(() => createWatercolorLeafGeometry(), []);
  const density = useGraphicsRuntime().effective.values.particles.density;
  const emissionBudget = useRef(0);
  const hadVelocity = useRef(false);
  const biomeCache = useRef({ position: new THREE.Vector3(Infinity, Infinity, Infinity), checkedAt: -Infinity, rate: 0 });
  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame(({ camera }, delta) => {
    if (!active) { emissionBudget.current = 0; hadVelocity.current = false; return; }
    observer.copy(camera.position);
    world.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
      observer.copy(character.visualPosition);
    });
    if (observer.lengthSq() < 1) return;
    up.copy(observer).normalize();
    const cache = biomeCache.current;
    const now = performance.now();
    if (now - cache.checkedAt >= 100 || cache.position.distanceToSquared(observer) >= 1) {
      const elevation = sampleEmberElevation(up.x, up.y, up.z);
      const biome = classifyEmberBiome(elevation, 0, up.x, up.y, up.z);
      cache.rate = biome === BiomeId.AutumnForest ? 17 : biome === BiomeId.GoldenMeadow ? 5 : 0;
      cache.checkedAt = now;
      cache.position.copy(observer);
    }
    const biomeRate = cache.rate;
    const windStrength = windUniforms.strength.value;
    tangentWind.copy(windUniforms.direction.value)
      .addScaledVector(up, -windUniforms.direction.value.dot(up));
    if (tangentWind.lengthSq() > 0.001) tangentWind.normalize();
    velocity.copy(tangentWind).multiplyScalar(1.2 + windStrength * 4)
      .addScaledVector(up, -1.1);

    const store = useVFXStore.getState();
    const particles = store.getParticles(SYSTEM_NAME);
    if (!particles) return;
    const uniforms = particles.uniforms as unknown as {
      gravity: { value: THREE.Vector3 };
      turbulenceIntensity: { value: number };
      turbulenceFrequency: { value: number };
    };
    if (!hadVelocity.current) {
      previousVelocity.copy(velocity);
      hadVelocity.current = true;
    }
    acceleration.subVectors(velocity, previousVelocity).multiplyScalar(1 / Math.max(delta, 0.001));
    previousVelocity.copy(velocity);
    uniforms.gravity.value.copy(acceleration.clampLength(0, 2)).addScaledVector(up, -0.4);
    uniforms.turbulenceIntensity.value = 1.3 + windStrength * 2.2;
    uniforms.turbulenceFrequency.value = 0.11;

    if (biomeRate === 0) {
      emissionBudget.current = 0;
      return;
    }
    emissionBudget.current += biomeRate * Math.min(delta, 0.1) * density;
    if (emissionBudget.current < 1) return;
    const count = Math.min(5, Math.floor(emissionBudget.current));
    emissionBudget.current -= count;
    emitter.copy(observer).addScaledVector(up, 8);
    emissionDirection.copy(velocity).normalize();
    const spread = 0.35;
    updateUniformsPartial(
      particles.uniforms as Parameters<typeof updateUniformsPartial>[0],
      {
        direction: [
          [emissionDirection.x - spread, emissionDirection.x + spread],
          [emissionDirection.y - spread, emissionDirection.y + spread],
          [emissionDirection.z - spread, emissionDirection.z + spread],
        ],
        speed: [velocity.length() * 0.55, velocity.length() * 1.3],
        emitterDirection: [up.x, up.y, up.z],
      },
    );
    store.emit(SYSTEM_NAME, {
      x: emitter.x, y: emitter.y, z: emitter.z, count,
    });
  });

  return <VFXParticles
    name={SYSTEM_NAME}
    geometry={geometry}
    maxParticles={Math.max(100, Math.round(420 * density))}
    autoStart={false}
    startPosition={[[0, 0], [0, 0], [0, 0]]}
    emitterShape={EmitterShape.SPHERE}
    emitterRadius={[4, 22]}
    emitterDirection={[0, 1, 0]}
    speed={[1.5, 5]}
    gravity={[0, 0, 0]}
    lifetime={[5, 9]}
    size={[0.45, 0.9]}
    colorStart={['#e58e32', '#f0bd4c', '#bb6232']}
    colorEnd={['#a4522c', '#ce8b3b']}
    fadeSize={[1, 0.55]}
    fadeOpacity={1}
    turbulence={{ intensity: 1.3, frequency: 0.11, speed: 0.45 }}
    appearance={Appearance.DEFAULT}
    lighting={Lighting.STANDARD}
    lightingParams={{ roughness: 1, metalness: 0, envMapIntensity: 0.35 }}
    blending={Blending.NORMAL}
    orientToDirection
    orientAxis="y"
    side={Side.DOUBLE}
    depthTest
  />;
}

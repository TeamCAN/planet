import * as THREE from "three";
import { playerMovementVFXSettings } from "./constants";
import { createSoftCircleTexture } from "./utils/createSoftCircleTexture";

const {
  maxParticles, spawnPerFrame, gravity, parkedY, size, color, opacity, minLifetime, maxLifetime,
  spawnXSpread, spawnY, spawnZ, velocityXSpread, velocityY, velocityZ,
} = playerMovementVFXSettings.decelSnow;

const _spawnPos = new THREE.Vector3();
const _spawnVel = new THREE.Vector3();

interface SnowParticle {
  velocity: THREE.Vector3;
  age: number;
  life: number;
}

// Plain classic-WebGL Points particle pool (no external VFX lib) representing snow kicked up
// behind the player while braking. Owns its own geometry/material/particle state; the caller
// just feeds it a spawn origin each frame and renders `.geometry`/`.material` via <points>.
export class SnowFlurryEmitter {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.PointsMaterial;

  private readonly texture: THREE.CanvasTexture;
  private readonly particles: SnowParticle[];
  private nextSlot = 0;

  constructor() {
    this.texture = createSoftCircleTexture();

    const positions = new Float32Array(maxParticles * 3);
    for (let i = 0; i < maxParticles; i++) positions[i * 3 + 1] = parkedY;

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));

    this.material = new THREE.PointsMaterial({
      color,
      size,
      map: this.texture,
      transparent: true,
      opacity,
      alphaTest: 0.05,
      depthWrite: false,
      sizeAttenuation: true,
    });

    this.particles = Array.from({ length: maxParticles }, () => ({
      velocity: new THREE.Vector3(),
      age: Infinity,
      life: 0,
    }));
  }

  // Advances the particle sim by `delta` seconds; spawns a fresh burst near `originPosition`
  // (kicked up + backward via `originQuaternion`, local +Z) when `spawning` is true.
  update(delta: number, spawning: boolean, originPosition: THREE.Vector3, originQuaternion: THREE.Quaternion) {
    const positions = this.geometry.attributes.position as THREE.BufferAttribute;

    if (spawning) {
      for (let n = 0; n < spawnPerFrame; n++) {
        const slot = this.nextSlot;
        this.nextSlot = (this.nextSlot + 1) % maxParticles;
        const p = this.particles[slot];

        _spawnPos.set(
          THREE.MathUtils.randFloatSpread(spawnXSpread),
          THREE.MathUtils.randFloat(spawnY[0], spawnY[1]),
          THREE.MathUtils.randFloat(spawnZ[0], spawnZ[1]),
        ).applyQuaternion(originQuaternion).add(originPosition);

        _spawnVel.set(
          THREE.MathUtils.randFloatSpread(velocityXSpread),
          THREE.MathUtils.randFloat(velocityY[0], velocityY[1]),
          THREE.MathUtils.randFloat(velocityZ[0], velocityZ[1]),
        ).applyQuaternion(originQuaternion);

        p.velocity.copy(_spawnVel);
        p.age = 0;
        p.life = THREE.MathUtils.randFloat(minLifetime, maxLifetime);

        positions.setXYZ(slot, _spawnPos.x, _spawnPos.y, _spawnPos.z);
      }
    }

    for (let i = 0; i < maxParticles; i++) {
      const p = this.particles[i];
      if (p.age >= p.life) continue;

      p.age += delta;
      p.velocity.y += gravity * delta;

      positions.setXYZ(
        i,
        positions.getX(i) + p.velocity.x * delta,
        positions.getY(i) + p.velocity.y * delta,
        positions.getZ(i) + p.velocity.z * delta,
      );

      if (p.age >= p.life) positions.setY(i, parkedY);
    }

    positions.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}

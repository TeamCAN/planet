import * as THREE from "three";
import { playerMovementVFXSettings } from "./constants";
import { createSoftCircleTexture } from "./utils/createSoftCircleTexture";

const { maxParticles, burstCount, gravity, parkedY, size, color, opacity, minLifetime, maxLifetime, speed } =
  playerMovementVFXSettings.collisionPop;

const _dir = new THREE.Vector3();

interface PopParticle {
  velocity: THREE.Vector3;
  age: number;
  life: number;
}

// One-shot radial "pop" of snow debris — plain classic-WebGL Points particle pool, same
// approach as SnowFlurryEmitter. Call `.burst(origin)` once per collision (caller is
// responsible for edge-detecting "just started colliding" — this class just spawns and
// integrates). Particles fling outward/upward in a hemisphere so they read as snow kicked
// off the impact point rather than half the burst vanishing into the ground.
export class CollisionPopEmitter {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.PointsMaterial;

  private readonly texture: THREE.CanvasTexture;
  private readonly particles: PopParticle[];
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

  burst(originPosition: THREE.Vector3) {
    const positions = this.geometry.attributes.position as THREE.BufferAttribute;

    for (let n = 0; n < burstCount; n++) {
      const slot = this.nextSlot;
      this.nextSlot = (this.nextSlot + 1) % maxParticles;
      const p = this.particles[slot];

      // hemisphere-biased random direction (upward half-weighted) so the burst reads as
      // debris flying off the impact point rather than half of it vanishing underground
      _dir.set(
        THREE.MathUtils.randFloatSpread(2),
        THREE.MathUtils.randFloat(0.3, 1.6),
        THREE.MathUtils.randFloatSpread(2),
      ).normalize();

      p.velocity.copy(_dir).multiplyScalar(THREE.MathUtils.randFloat(speed[0], speed[1]));
      p.age = 0;
      p.life = THREE.MathUtils.randFloat(minLifetime, maxLifetime);

      positions.setXYZ(slot, originPosition.x, originPosition.y, originPosition.z);
    }

    positions.needsUpdate = true;
  }

  update(delta: number) {
    const positions = this.geometry.attributes.position as THREE.BufferAttribute;
    let anyActive = false;

    for (let i = 0; i < maxParticles; i++) {
      const p = this.particles[i];
      if (p.age >= p.life) continue;

      anyActive = true;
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

    if (anyActive) positions.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}

import * as THREE from "three";
import { obstacleBreakVFXSettings } from "./constants";
import { createSoftCircleTexture } from "./utils/createSoftCircleTexture";

const { gravity, parkedY, radiusScaleRange } = obstacleBreakVFXSettings;

type BurstLayerSettings = typeof obstacleBreakVFXSettings.snow;

const _up = new THREE.Vector3();
const _tangentA = new THREE.Vector3();
const _tangentB = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _spawn = new THREE.Vector3();
const _gravityDir = new THREE.Vector3();
const _xAxis = new THREE.Vector3(1, 0, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);

interface BreakParticle {
  velocity: THREE.Vector3;
  age: number;
  life: number;
}

// 장애물이 부서진 지점에서 행성 표면 바깥(반지름 방향)으로 튀어 오르는 Points 파티클 풀.
// CollisionPopEmitter와 같은 구조지만, 구형 행성 위에서 쓰기 위해 "위"를 월드 Y가 아닌
// 원점 기준 반지름 방향으로 잡고 중력도 행성 중심을 향하게 한다.
export class ObstacleBreakEmitter {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.PointsMaterial;

  private readonly texture: THREE.CanvasTexture;
  private readonly particles: BreakParticle[];
  private readonly settings: BurstLayerSettings;
  private nextSlot = 0;
  private activeCount = 0;

  constructor(settings: BurstLayerSettings) {
    this.settings = settings;
    this.texture = createSoftCircleTexture();

    const positions = new Float32Array(settings.maxParticles * 3);
    for (let i = 0; i < settings.maxParticles; i++) positions[i * 3 + 1] = parkedY;

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));

    this.material = new THREE.PointsMaterial({
      color: settings.color,
      size: settings.size,
      map: this.texture,
      transparent: true,
      opacity: settings.opacity,
      alphaTest: 0.05,
      depthWrite: false,
      sizeAttenuation: true,
    });

    this.particles = Array.from({ length: settings.maxParticles }, () => ({
      velocity: new THREE.Vector3(),
      age: Infinity,
      life: 0,
    }));
  }

  burst(center: THREE.Vector3, obstacleRadius: number) {
    const { burstCount, lifetime, speed, upBias } = this.settings;
    const positions = this.geometry.attributes.position as THREE.BufferAttribute;
    const scale = THREE.MathUtils.clamp(obstacleRadius, radiusScaleRange[0], radiusScaleRange[1]);

    _up.copy(center).normalize();
    _tangentA.crossVectors(_up, Math.abs(_up.x) < 0.9 ? _xAxis : _zAxis).normalize();
    _tangentB.crossVectors(_up, _tangentA).normalize();

    for (let n = 0; n < burstCount; n++) {
      const slot = this.nextSlot;
      this.nextSlot = (this.nextSlot + 1) % this.settings.maxParticles;
      const p = this.particles[slot];
      if (p.age >= p.life) this.activeCount++;

      // 표면 접선 방향으로 퍼지면서 바깥쪽으로 치우친 반구 방향
      _dir.copy(_tangentA).multiplyScalar(THREE.MathUtils.randFloatSpread(2))
        .addScaledVector(_tangentB, THREE.MathUtils.randFloatSpread(2))
        .addScaledVector(_up, THREE.MathUtils.randFloat(upBias[0], upBias[1]))
        .normalize();

      _spawn.copy(center)
        .addScaledVector(_tangentA, THREE.MathUtils.randFloatSpread(scale))
        .addScaledVector(_tangentB, THREE.MathUtils.randFloatSpread(scale))
        .addScaledVector(_up, THREE.MathUtils.randFloat(0, scale));

      p.velocity.copy(_dir).multiplyScalar(THREE.MathUtils.randFloat(speed[0], speed[1]) * Math.sqrt(scale));
      p.age = 0;
      p.life = THREE.MathUtils.randFloat(lifetime[0], lifetime[1]);

      positions.setXYZ(slot, _spawn.x, _spawn.y, _spawn.z);
    }

    positions.needsUpdate = true;
  }

  update(delta: number) {
    if (this.activeCount === 0) return;
    const positions = this.geometry.attributes.position as THREE.BufferAttribute;

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.age >= p.life) continue;

      p.age += delta;
      _gravityDir.set(positions.getX(i), positions.getY(i), positions.getZ(i)).normalize();
      p.velocity.addScaledVector(_gravityDir, -gravity * delta);

      positions.setXYZ(
        i,
        positions.getX(i) + p.velocity.x * delta,
        positions.getY(i) + p.velocity.y * delta,
        positions.getZ(i) + p.velocity.z * delta,
      );

      if (p.age >= p.life) {
        positions.setXYZ(i, 0, parkedY, 0);
        this.activeCount--;
      }
    }

    positions.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}

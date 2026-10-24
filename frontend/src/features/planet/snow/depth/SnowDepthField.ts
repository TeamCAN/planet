import { snowProjectionTouchesChunks } from './snowProjectionFootprint';
import * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { texture } from 'three/tsl';
import { getRendererBackendName } from '@/features/graphic/renderer/rendererCapabilities';
import { planetSettings } from '@/features/planet/constants';
import { SnowChunkStore } from './SnowChunkStore';
import {
  type SnowDepthBackend,
  type SnowDepthProjection,
  type SnowTrailEvent,
} from './snowDepthBackend';
import { WebGpuSnowDepthBackend } from './WebGpuSnowDepthBackend';
import { WebGlSnowDepthBackend } from './WebGlSnowDepthBackend';

export interface SnowDepthFieldConfig {
  rtSize: number;
  orthoHalfSize: number;
  camHeight: number;
  threshold: number;
  brushHardness: number;
  recenterRatio: number;
  recenterRowsPerFrame: number;
  trailSubdivisionRatio: number;
}

const DEFAULTS: SnowDepthFieldConfig = {
  rtSize: 1024,
  orthoHalfSize: 150,
  camHeight: Math.max(1500, planetSettings.mountainHeight + 200),
  threshold: 0.5,
  brushHardness: 0.92,
  recenterRatio: 0.75,
  recenterRowsPerFrame: 64,
  trailSubdivisionRatio: 0.25,
};

const PLANET_CENTER = new THREE.Vector3();

class SnowDepthFieldImpl {
  private readonly fallbackTexture: THREE.DataTexture;
  private readonly configValue: SnowDepthFieldConfig = { ...DEFAULTS };
  private renderer: WebGPURenderer | null = null;
  private backend: SnowDepthBackend | null = null;
  private initialized = false;
  private hasInitializedBefore = false;
  private snowCamera: THREE.OrthographicCamera | null = null;
  private pendingSnowCamera: THREE.OrthographicCamera | null = null;
  private activeProjection: SnowDepthProjection = createProjection();
  private pendingProjection: SnowDepthProjection = createProjection();
  private snowCameraCentered = false;
  private recenterPending = false;
  private needsWorldRefresh = false;

  readonly snowDepthUniform: { value: THREE.Texture };
  readonly snowDepthNode: ReturnType<typeof texture>;
  readonly snowCamVPUniform = { value: this.activeProjection.viewProjection };
  readonly snowCamRightUniform = { value: this.activeProjection.right };
  readonly snowCamUpUniform = { value: this.activeProjection.up };
  readonly snowWorldPerTexelUniform = {
    value: DEFAULTS.orthoHalfSize * 2 / DEFAULTS.rtSize,
  };
  readonly snowRtTexelSizeUniform = { value: 1 / DEFAULTS.rtSize };
  readonly snowOrthoHalfSizeUniform = { value: DEFAULTS.orthoHalfSize };

  private readonly tempA = new THREE.Vector3();
  private readonly tempB = new THREE.Vector3();
  private readonly tempC = new THREE.Vector3();
  private readonly tempD = new THREE.Vector3();

  constructor() {
    this.fallbackTexture = new THREE.DataTexture(
      new Uint8Array([255]),
      1,
      1,
      THREE.RedFormat,
    );
    this.fallbackTexture.needsUpdate = true;
    this.snowDepthUniform = { value: this.fallbackTexture };
    this.snowDepthNode = texture(this.fallbackTexture);
  }

  get config(): Readonly<SnowDepthFieldConfig> {
    return this.configValue;
  }

  get threshold(): number {
    return this.configValue.threshold;
  }

  get backendKind(): SnowDepthBackend['kind'] | null {
    return this.backend?.kind ?? null;
  }

  init(renderer: WebGPURenderer, config?: Partial<SnowDepthFieldConfig>): void {
    if (this.initialized && this.renderer === renderer) return;
    this.backend?.dispose();
    this.renderer = renderer;
    if (config) Object.assign(this.configValue, config);

    const backendConfig = {
      rtSize: this.configValue.rtSize,
      orthoHalfSize: this.configValue.orthoHalfSize,
      recenterRowsPerFrame: this.configValue.recenterRowsPerFrame,
    };
    this.backend = getRendererBackendName(renderer) === 'webgpu'
      ? new WebGpuSnowDepthBackend(renderer, backendConfig)
      : new WebGlSnowDepthBackend(renderer, backendConfig);
    this.snowDepthUniform.value = this.backend.texture;
    this.snowDepthNode.value = this.backend.texture;
    this.snowWorldPerTexelUniform.value = (
      this.configValue.orthoHalfSize * 2 / this.configValue.rtSize
    );
    this.snowRtTexelSizeUniform.value = 1 / this.configValue.rtSize;
    this.snowOrthoHalfSizeUniform.value = this.configValue.orthoHalfSize;

    this.snowCamera = createSnowCamera(this.configValue);
    this.pendingSnowCamera = this.snowCamera.clone();
    this.snowCameraCentered = false;
    this.recenterPending = false;
    if (this.hasInitializedBefore) this.needsWorldRefresh = true;
    this.hasInitializedBefore = true;
    this.initialized = true;
  }

  waitUntilPrepared(): Promise<void> {
    return this.backend?.preparation ?? Promise.resolve();
  }

  update(snowballPosition: THREE.Vector3): void {
    const backend = this.backend;
    if (!this.initialized || !backend || !this.snowCamera) return;
    if (backend.prepared === false) return;
    if (snowballPosition.lengthSq() < 1e-8) return;

    if (this.needsWorldRefresh && this.snowCameraCentered) this.refreshWorld();
    backend.flush();
    backend.update?.();
    if (!this.snowCameraCentered) {
      this.activateCamera(snowballPosition);
      return;
    }

    if (this.recenterPending) {
      if (backend.continueRecenter()) this.commitPendingRecenter();
      return;
    }

    const sphereUp = this.tempA.copy(this.activeProjection.center)
      .sub(PLANET_CENTER)
      .normalize();
    const toSnowball = this.tempB.copy(snowballPosition).sub(this.activeProjection.center);
    const alongUp = sphereUp.dot(toSnowball);
    const tangentDistance = Math.sqrt(
      Math.max(0, toSnowball.lengthSq() - alongUp * alongUp),
    );
    if (tangentDistance > this.configValue.orthoHalfSize * this.configValue.recenterRatio) {
      this.beginRecenter(snowballPosition);
    }
  }

  stampTrail(fromWorld: THREE.Vector3, toWorld: THREE.Vector3, radius: number): void {
    const backend = this.backend;
    if (radius <= 0) return;

    const event: SnowTrailEvent = {
      fromWorld,
      toWorld,
      radius,
      hardness: this.configValue.brushHardness,
    };
    SnowChunkStore.stampLine(
      fromWorld.x,
      fromWorld.y,
      fromWorld.z,
      toWorld.x,
      toWorld.y,
      toWorld.z,
      radius,
      this.configValue.trailSubdivisionRatio,
      this.configValue.brushHardness,
    );
    if (this.initialized && backend) backend.stampTrail(event);
    else this.needsWorldRefresh = true;
  }

  hasSnowAt(worldPosition: THREE.Vector3): boolean {
    return SnowChunkStore.hasSnowAt(
      worldPosition.x,
      worldPosition.y,
      worldPosition.z,
      this.configValue.threshold,
    );
  }

  sampleDepth(worldPosition: THREE.Vector3): number {
    return SnowChunkStore.sample(worldPosition.x, worldPosition.y, worldPosition.z);
  }

  resetWorld(): void {
    SnowChunkStore.resetAll();
    this.needsWorldRefresh = false;
    if (this.initialized && this.backend && this.snowCameraCentered) {
      this.refreshWorld();
    }
  }

  refreshWorld(chunks?: readonly number[]): void {
    if (chunks && this.snowCameraCentered && !snowProjectionTouchesChunks(this.activeProjection.center, this.configValue.orthoHalfSize, chunks)
      && (!this.recenterPending || !snowProjectionTouchesChunks(this.pendingProjection.center, this.configValue.orthoHalfSize, chunks))) return;
    if (!this.initialized || !this.backend || !this.snowCameraCentered
      || this.backend.prepared === false) {
      this.needsWorldRefresh = true;
      return;
    }
    this.backend.refresh(this.activeProjection);
    this.needsWorldRefresh = false;
  }

  clearSnowArea(centerWorld: THREE.Vector3, radius: number): void {
    this.clearSnowAreas([{ centerWorld, radius }]);
  }

  clearSnowAreas(areas: ReadonlyArray<{ centerWorld: THREE.Vector3; radius: number }>, flush = true): void {
    const restoreEvents: SnowTrailEvent[] = [];
    for (const { centerWorld, radius } of areas) {
      if (radius <= 0) continue;
      const clearRadius = radius;
      SnowChunkStore.restorePoint(
        centerWorld.x,
        centerWorld.y,
        centerWorld.z,
        clearRadius,
      );
      restoreEvents.push({
        fromWorld: centerWorld,
        toWorld: centerWorld,
        radius: clearRadius,
        hardness: this.configValue.brushHardness,
      });
    }
    if (restoreEvents.length === 0) return;
    if (!this.initialized || !this.backend || !this.snowCameraCentered) return;
    if (this.backend.prepared === false) return;
    for (const event of restoreEvents) this.backend.restoreSnow(event);
    if (flush) this.backend.flush();
  }

  dispose(renderer?: WebGPURenderer): void {
    if (renderer && renderer !== this.renderer) return;
    this.backend?.dispose();
    this.backend = null;
    this.renderer = null;
    this.snowCamera = null;
    this.pendingSnowCamera = null;
    this.snowCameraCentered = false;
    this.recenterPending = false;
    this.needsWorldRefresh = false;
    this.initialized = false;
    this.snowDepthUniform.value = this.fallbackTexture;
    this.snowDepthNode.value = this.fallbackTexture;
  }

  private activateCamera(snowballPosition: THREE.Vector3): void {
    if (!this.snowCamera || !this.backend) return;
    this.configureProjection(this.snowCamera, snowballPosition, this.activeProjection);
    this.backend.activate(this.activeProjection);
    if (this.needsWorldRefresh) {
      this.backend.refresh(this.activeProjection);
      this.needsWorldRefresh = false;
    }
    this.snowCameraCentered = true;
  }

  private beginRecenter(snowballPosition: THREE.Vector3): void {
    if (!this.pendingSnowCamera || !this.backend) return;
    this.configureProjection(this.pendingSnowCamera, snowballPosition, this.pendingProjection);
    this.recenterPending = !this.backend.beginRecenter(
      this.activeProjection,
      this.pendingProjection,
    );
    if (!this.recenterPending) this.commitPendingRecenter();
  }

  private commitPendingRecenter(): void {
    this.activeProjection.center.copy(this.pendingProjection.center);
    this.activeProjection.right.copy(this.pendingProjection.right);
    this.activeProjection.up.copy(this.pendingProjection.up);
    this.activeProjection.viewProjection.copy(this.pendingProjection.viewProjection);
    this.recenterPending = false;
    if (this.backend) {
      this.snowDepthUniform.value = this.backend.texture;
      this.snowDepthNode.value = this.backend.texture;
    }
  }

  private configureProjection(
    camera: THREE.OrthographicCamera,
    center: THREE.Vector3,
    projection: SnowDepthProjection,
  ): void {
    projection.center.copy(center);
    const sphereUp = this.tempA.copy(center).sub(PLANET_CENTER).normalize();
    camera.position.copy(center).addScaledVector(sphereUp, this.configValue.camHeight);

    const reference = this.tempB.set(0, 1, 0);
    if (Math.abs(sphereUp.dot(reference)) > 0.99) reference.set(0, 0, 1);
    const right = this.tempC.crossVectors(reference, sphereUp).normalize();
    camera.up.crossVectors(sphereUp, right).normalize();
    camera.lookAt(center);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    camera.matrixWorld.extractBasis(projection.right, projection.up, this.tempD);
    projection.viewProjection.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
  }
}

function createProjection(): SnowDepthProjection {
  return {
    center: new THREE.Vector3(),
    right: new THREE.Vector3(1, 0, 0),
    up: new THREE.Vector3(0, 1, 0),
    viewProjection: new THREE.Matrix4(),
  };
}

function createSnowCamera(config: SnowDepthFieldConfig): THREE.OrthographicCamera {
  return new THREE.OrthographicCamera(
    -config.orthoHalfSize,
    config.orthoHalfSize,
    config.orthoHalfSize,
    -config.orthoHalfSize,
    0.1,
    config.camHeight * 2,
  );
}

export const SnowDepthField = new SnowDepthFieldImpl();

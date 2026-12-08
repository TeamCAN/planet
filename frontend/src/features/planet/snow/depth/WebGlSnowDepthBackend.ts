import { DirtyRowRefresh } from './DirtyRowRefresh';
import * as THREE from 'three';
import {
  NodeMaterial,
  QuadMesh,
  RendererUtils,
  RenderTarget,
  type Node,
  type WebGPURenderer,
} from 'three/webgpu';
import type { RendererState } from 'three/src/renderers/common/RendererUtils.js';
import {
  Fn,
  If,
  Loop,
  float,
  select,
  smoothstep,
  texture,
  uint,
  uniform,
  uniformArray,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { graphicsPerformanceCounters } from '@/features/graphic/renderer/graphicsPerformanceCounters';
import { SnowChunkStore } from './SnowChunkStore';
import {
  cloneSnowDepthProjection,
  MAX_SNOW_TRAIL_EVENTS,
  type SnowDepthBackend,
  type SnowDepthBackendConfig,
  type SnowDepthProjection,
  type SnowTrailEvent,
} from './snowDepthBackend';
import {
  mergePixelBounds,
  projectSnowTrail,
  type PixelBounds,
  type ProjectedSnowTrail,
} from './snowDepthMath';

interface QueuedSnowBrushEvent extends SnowTrailEvent {
  readonly restore: boolean;
}

export class WebGlSnowDepthBackend implements SnowDepthBackend {
  readonly kind = 'webgl' as const;

  private readonly targets: [RenderTarget, RenderTarget];
  private activeTargetIndex = 0;
  private readonly trailQueue: QueuedSnowBrushEvent[] = [];
  private readonly eventAValues = createVector4Array();
  private readonly eventBValues = createVector4Array();
  private readonly eventCountNode = uniform(0, 'uint');
  private readonly activeCenterNode = uniform(new THREE.Vector3());
  private readonly activeRightNode = uniform(new THREE.Vector3());
  private readonly activeUpNode = uniform(new THREE.Vector3());
  private readonly nextCenterNode = uniform(new THREE.Vector3());
  private readonly nextRightNode = uniform(new THREE.Vector3());
  private readonly nextUpNode = uniform(new THREE.Vector3());
  private readonly brushMaterials: [NodeMaterial, NodeMaterial];
  private readonly copyMaterials: [NodeMaterial, NodeMaterial];
  private readonly recenterMaterials: [NodeMaterial, NodeMaterial];
  private readonly fillMaterial: NodeMaterial;
  private readonly refreshMaterial: NodeMaterial;
  private readonly quad = new QuadMesh();
  private rendererState = {} as RendererState;
  private readonly refillData: Uint8Array;
  private readonly refillTexture: THREE.DataTexture;
  private pendingRefresh: { projection: SnowDepthProjection; rows: DirtyRowRefresh } | null = null;
  private activeProjection: SnowDepthProjection | null = null;
  private pendingRecenter: { active: SnowDepthProjection; next: SnowDepthProjection; row: number } | null = null;
  private readonly renderer: WebGPURenderer;
  private readonly config: SnowDepthBackendConfig;

  constructor(
    renderer: WebGPURenderer,
    config: SnowDepthBackendConfig,
  ) {
    this.renderer = renderer;
    this.config = config;
    this.targets = [this.createRenderTarget(), this.createRenderTarget()];
    this.refillData = new Uint8Array(config.rtSize * config.rtSize);
    this.refillData.fill(255);
    this.refillTexture = new THREE.DataTexture(
      this.refillData,
      config.rtSize,
      config.rtSize,
      THREE.RedFormat,
      THREE.UnsignedByteType,
    );
    this.refillTexture.minFilter = THREE.LinearFilter;
    this.refillTexture.magFilter = THREE.LinearFilter;
    this.refillTexture.generateMipmaps = false;
    this.refillTexture.colorSpace = THREE.NoColorSpace;
    this.refillTexture.needsUpdate = true;

    this.brushMaterials = [
      this.createBrushMaterial(this.targets[0].texture),
      this.createBrushMaterial(this.targets[1].texture),
    ];
    this.copyMaterials = [
      this.createCopyMaterial(this.targets[1].texture),
      this.createCopyMaterial(this.targets[0].texture),
    ];
    this.recenterMaterials = [
      this.createRecenterMaterial(this.targets[0].texture),
      this.createRecenterMaterial(this.targets[1].texture),
    ];
    this.fillMaterial = this.createMaterial(vec4(1, 1, 1, 1));
    this.refreshMaterial = this.createCopyMaterial(this.refillTexture);
    this.renderPass(this.targets[0], this.fillMaterial);
    this.renderPass(this.targets[1], this.fillMaterial);
    this.warmupMaterials();
  }

  get texture(): THREE.Texture {
    return this.targets[this.activeTargetIndex].texture;
  }

  activate(projection: SnowDepthProjection): void {
    this.activeProjection = cloneSnowDepthProjection(projection);
  }

  beginRecenter(
    activeProjection: SnowDepthProjection,
    nextProjection: SnowDepthProjection,
  ): boolean {
    this.flush();
    this.refillData.fill(255);
    this.pendingRecenter = {
      active: cloneSnowDepthProjection(activeProjection),
      next: cloneSnowDepthProjection(nextProjection),
      row: 0,
    };
    return this.continueRecenter();
  }

  continueRecenter(): boolean {
    const pending = this.pendingRecenter;
    if (!pending) return true;
    const nextRow = Math.min(this.config.rtSize,
      pending.row + Math.max(1, this.config.recenterRowsPerFrame));
    this.prepareRefillData(pending.active, pending.next, pending.row, nextRow);
    pending.row = nextRow;
    if (nextRow < this.config.rtSize) return false;
    this.refillTexture.needsUpdate = true;
    graphicsPerformanceCounters.recordTextureUpload(this.refillData.byteLength);
    this.flush();
    const { active, next } = pending;
    this.pendingRecenter = null;
    this.updateProjectionUniforms(active, next);
    const nextTargetIndex = this.activeTargetIndex === 0 ? 1 : 0;
    this.renderPass(
      this.targets[nextTargetIndex],
      this.recenterMaterials[this.activeTargetIndex],
    );
    this.activeTargetIndex = nextTargetIndex;
    this.activeProjection = next;
    if (this.pendingRefresh) this.refresh(next);
    return true;
  }

  stampTrail(event: SnowTrailEvent): void {
    this.invalidateRefresh(event);
    if (this.trailQueue.length >= MAX_SNOW_TRAIL_EVENTS) this.flush();
    this.trailQueue.push({
      fromWorld: event.fromWorld.clone(),
      toWorld: event.toWorld.clone(),
      radius: event.radius,
      hardness: event.hardness,
      restore: false,
    });
  }

  restoreSnow(event: SnowTrailEvent): void {
    this.invalidateRefresh(event);
    if (this.trailQueue.length >= MAX_SNOW_TRAIL_EVENTS) this.flush();
    this.trailQueue.push({
      fromWorld: event.fromWorld.clone(),
      toWorld: event.toWorld.clone(),
      radius: event.radius,
      hardness: event.hardness,
      restore: true,
    });
  }

  refresh(projection: SnowDepthProjection): void {
    this.flush();
    this.pendingRefresh = { projection: cloneSnowDepthProjection(projection), rows: new DirtyRowRefresh(this.config.rtSize) };
  }

  update(): void {
    const pending = this.pendingRefresh;
    if (!pending || this.pendingRecenter) return;
    if (!pending.rows.advance(Math.max(1, this.config.recenterRowsPerFrame), row => this.prepareFullRefillData(pending.projection, row, row + 1))) return;
    this.pendingRefresh = null;
    this.refillTexture.needsUpdate = true;
    graphicsPerformanceCounters.recordTextureUpload(this.refillData.byteLength);
    this.renderPass(this.targets[this.activeTargetIndex], this.refreshMaterial);
  }

  private invalidateRefresh(event: SnowTrailEvent): void {
    const pending = this.pendingRefresh;
    if (!pending) return;
    const bounds = projectSnowTrail(event, pending.projection, this.config.rtSize, this.config.orthoHalfSize);
    if (bounds) pending.rows.invalidate(bounds.yMin - 2, bounds.yMax + 3);
  }

  flush(): void {
    const projection = this.activeProjection;
    if (!projection || this.trailQueue.length === 0) return;

    let eventCount = 0;
    let dirtyBounds: PixelBounds | null = null;
    for (const event of this.trailQueue) {
      const worldProjected = projectSnowTrail(
        event,
        projection,
        this.config.rtSize,
        this.config.orthoHalfSize,
      );
      if (!worldProjected) continue;
      dirtyBounds = mergePixelBounds(dirtyBounds, worldProjected);
      const projected = flipProjectedTrailY(worldProjected, this.config.rtSize);

      this.eventAValues[eventCount].set(
        projected.ax,
        projected.ay,
        projected.bx,
        projected.by,
      );
      this.eventBValues[eventCount].set(
        projected.radius,
        projected.hardness,
        event.restore ? 1 : 0,
        0,
      );
      eventCount += 1;
    }
    this.trailQueue.length = 0;
    if (eventCount === 0 || !dirtyBounds) return;

    this.eventCountNode.value = eventCount;
    const source = this.targets[this.activeTargetIndex];
    const target = this.targets[this.activeTargetIndex === 0 ? 1 : 0];
    this.renderPass(target, this.brushMaterials[this.activeTargetIndex], dirtyBounds);
    this.renderPass(source, this.copyMaterials[this.activeTargetIndex], dirtyBounds);
    graphicsPerformanceCounters.recordBufferUpload(
      eventCount * 8 * Float32Array.BYTES_PER_ELEMENT,
    );
  }

  dispose(): void {
    this.pendingRefresh = null;
    this.pendingRecenter = null;
    this.trailQueue.length = 0;
    this.fillMaterial.dispose();
    this.refreshMaterial.dispose();
    for (const material of this.brushMaterials) material.dispose();
    for (const material of this.copyMaterials) material.dispose();
    for (const material of this.recenterMaterials) material.dispose();
    for (const target of this.targets) target.dispose();
    this.refillTexture.dispose();
    this.activeProjection = null;
  }

  private createRenderTarget(): RenderTarget {
    const target = new RenderTarget(this.config.rtSize, this.config.rtSize, {
      depthBuffer: false,
      stencilBuffer: false,
    });
    target.texture.format = THREE.RGBAFormat;
    target.texture.type = THREE.UnsignedByteType;
    target.texture.minFilter = THREE.LinearFilter;
    target.texture.magFilter = THREE.LinearFilter;
    target.texture.generateMipmaps = false;
    target.texture.colorSpace = THREE.NoColorSpace;
    return target;
  }

  private createBrushMaterial(source: THREE.Texture): NodeMaterial {
    const eventANode = uniformArray(this.eventAValues, 'vec4');
    const eventBNode = uniformArray(this.eventBValues, 'vec4');
    const sourceNode = texture(source);
    const outputNode = Fn(() => {
      const quadUv = uv();
      const rasterUv = vec2(quadUv.x, quadUv.y.oneMinus());
      const pixelCenter = rasterUv.mul(float(this.config.rtSize));
      const depth = sourceNode.sample(quadUv).r.toVar();

      Loop(MAX_SNOW_TRAIL_EVENTS, ({ i }) => {
        If(uint(i).lessThan(this.eventCountNode), () => {
          const eventA = eventANode.element(i);
          const eventB = eventBNode.element(i);
          const segment = eventA.zw.sub(eventA.xy);
          const segmentLengthSquared = segment.dot(segment);
          const segmentT = pixelCenter.sub(eventA.xy).dot(segment)
            .div(segmentLengthSquared.max(1e-8))
            .clamp(0, 1);
          const normalizedDistance = pixelCenter
            .sub(eventA.xy.add(segment.mul(segmentT)))
            .length()
            .div(eventB.x.max(1e-4));
          const erase = smoothstep(eventB.y, float(1), normalizedDistance);
          depth.assign(select(
            eventB.z.greaterThan(0.5),
            depth.max(erase.oneMinus()),
            depth.min(erase),
          ));
        });
      });

      return vec4(depth, depth, depth, 1);
    })();
    return this.createMaterial(outputNode);
  }

  private createCopyMaterial(source: THREE.Texture): NodeMaterial {
    const sourceNode = texture(source);
    const outputNode = Fn(() => {
      const depth = sourceNode.sample(uv()).r;
      return vec4(depth, depth, depth, 1);
    })();
    return this.createMaterial(outputNode);
  }

  private createRecenterMaterial(source: THREE.Texture): NodeMaterial {
    const sourceNode = texture(source);
    const refillNode = texture(this.refillTexture);
    const outputNode = Fn(() => {
      const currentUv = uv();
      const local = currentUv.sub(0.5).mul(float(this.config.orthoHalfSize * 2));
      const worldPosition = vec3(this.nextCenterNode)
        .add(vec3(this.nextRightNode).mul(local.x))
        .add(vec3(this.nextUpNode).mul(local.y));
      const delta = worldPosition.sub(vec3(this.activeCenterNode));
      const oldUv = vec2(
        delta.dot(vec3(this.activeRightNode)),
        delta.dot(vec3(this.activeUpNode)),
      ).div(float(this.config.orthoHalfSize * 2)).add(0.5);
      const oldInside = oldUv.x.greaterThanEqual(0)
        .and(oldUv.x.lessThanEqual(1))
        .and(oldUv.y.greaterThanEqual(0))
        .and(oldUv.y.lessThanEqual(1));
      const reprojectedDepth = sourceNode.sample(oldUv.clamp(0, 1)).r;
      const refillDepth = refillNode.sample(currentUv).r;
      const depth = select(oldInside, reprojectedDepth, refillDepth);
      return vec4(depth, depth, depth, 1);
    })();
    return this.createMaterial(outputNode);
  }

  private createMaterial(outputNode: Node): NodeMaterial {
    const material = new NodeMaterial();
    material.outputNode = outputNode;
    material.depthTest = false;
    material.depthWrite = false;
    material.blending = THREE.NoBlending;
    material.toneMapped = false;
    return material;
  }

  private renderPass(
    target: RenderTarget,
    material: NodeMaterial,
    bounds?: PixelBounds,
  ): void {
    this.rendererState = RendererUtils.resetRendererState(
      this.renderer,
      this.rendererState,
    );

    try {
      target.viewport.set(0, 0, this.config.rtSize, this.config.rtSize);
      target.scissorTest = bounds !== undefined;
      if (bounds) target.scissor.set(bounds.xMin, bounds.yMin,
        bounds.xMax - bounds.xMin + 1, bounds.yMax - bounds.yMin + 1);
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.renderer.outputColorSpace = THREE.NoColorSpace;
      this.renderer.autoClear = false;
      this.renderer.setRenderTarget(target);
      this.quad.material = material;
      this.quad.render(this.renderer);
    } finally {
      RendererUtils.restoreRendererState(this.renderer, this.rendererState);
    }
  }

  private warmupMaterials(): void {
    this.eventCountNode.value = 0;
    this.renderPass(this.targets[1], this.brushMaterials[0]);
    this.renderPass(this.targets[0], this.brushMaterials[1]);
    this.renderPass(this.targets[0], this.copyMaterials[0]);
    this.renderPass(this.targets[1], this.copyMaterials[1]);
    this.renderPass(this.targets[1], this.recenterMaterials[0]);
    this.renderPass(this.targets[0], this.recenterMaterials[1]);
    this.renderPass(this.targets[0], this.refreshMaterial);
  }

  private updateProjectionUniforms(
    activeProjection: SnowDepthProjection,
    nextProjection: SnowDepthProjection,
  ): void {
    this.activeCenterNode.value.copy(activeProjection.center);
    this.activeRightNode.value.copy(activeProjection.right);
    this.activeUpNode.value.copy(activeProjection.up);
    this.nextCenterNode.value.copy(nextProjection.center);
    this.nextRightNode.value.copy(nextProjection.right);
    this.nextUpNode.value.copy(nextProjection.up);
  }

  private prepareRefillData(
    activeProjection: SnowDepthProjection,
    nextProjection: SnowDepthProjection,
    startRow: number,
    endRow: number,
  ): void {
    const size = this.config.rtSize;
    const fullExtent = this.config.orthoHalfSize * 2;
    const inverseSize = 1 / size;
    const inverseFullExtent = 1 / fullExtent;

    for (let y = startRow; y < endRow; y += 1) {
      const localY = ((y + 0.5) * inverseSize - 0.5) * fullExtent;
      for (let x = 0; x < size; x += 1) {
        const localX = ((x + 0.5) * inverseSize - 0.5) * fullExtent;
        const worldX = nextProjection.center.x
          + localX * nextProjection.right.x + localY * nextProjection.up.x;
        const worldY = nextProjection.center.y
          + localX * nextProjection.right.y + localY * nextProjection.up.y;
        const worldZ = nextProjection.center.z
          + localX * nextProjection.right.z + localY * nextProjection.up.z;
        const deltaX = worldX - activeProjection.center.x;
        const deltaY = worldY - activeProjection.center.y;
        const deltaZ = worldZ - activeProjection.center.z;
        const u = (
          deltaX * activeProjection.right.x
          + deltaY * activeProjection.right.y
          + deltaZ * activeProjection.right.z
        ) * inverseFullExtent + 0.5;
        const v = (
          deltaX * activeProjection.up.x
          + deltaY * activeProjection.up.y
          + deltaZ * activeProjection.up.z
        ) * inverseFullExtent + 0.5;
        if (u >= 0 && u <= 1 && v >= 0 && v <= 1) continue;

        this.refillData[y * size + x] = Math.floor(
          SnowChunkStore.sample(worldX, worldY, worldZ) * 255,
        );
      }
    }

  }

  private prepareFullRefillData(projection: SnowDepthProjection, startRow: number, endRow: number): void {
    const size = this.config.rtSize;
    const fullExtent = this.config.orthoHalfSize * 2;
    const inverseSize = 1 / size;

    for (let y = startRow; y < endRow; y += 1) {
      const localY = ((y + 0.5) * inverseSize - 0.5) * fullExtent;
      for (let x = 0; x < size; x += 1) {
        const localX = ((x + 0.5) * inverseSize - 0.5) * fullExtent;
        const worldX = projection.center.x
          + localX * projection.right.x + localY * projection.up.x;
        const worldY = projection.center.y
          + localX * projection.right.y + localY * projection.up.y;
        const worldZ = projection.center.z
          + localX * projection.right.z + localY * projection.up.z;
        this.refillData[y * size + x] = Math.floor(
          SnowChunkStore.sample(worldX, worldY, worldZ) * 255,
        );
      }
    }

  }
}

function createVector4Array(): THREE.Vector4[] {
  return Array.from(
    { length: MAX_SNOW_TRAIL_EVENTS },
    () => new THREE.Vector4(),
  );
}

function flipProjectedTrailY(
  trail: ProjectedSnowTrail,
  textureSize: number,
): ProjectedSnowTrail {
  const ay = textureSize - trail.ay;
  const by = textureSize - trail.by;
  return {
    ...trail,
    ay,
    by,
    yMin: Math.max(0, Math.floor(Math.min(ay, by) - trail.radius)),
    yMax: Math.min(
      textureSize - 1,
      Math.ceil(Math.max(ay, by) + trail.radius),
    ),
  };
}

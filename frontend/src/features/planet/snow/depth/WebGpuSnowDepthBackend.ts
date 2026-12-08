import { DirtyRowRefresh } from './DirtyRowRefresh';
import * as THREE from 'three';
import {
  StorageBufferAttribute,
  StorageTexture,
  type WebGPURenderer,
} from 'three/webgpu';
import {
  Fn,
  If,
  Loop,
  float,
  globalId,
  ivec2,
  select,
  smoothstep,
  storage,
  texture,
  textureLoad,
  textureStore,
  uint,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type ComputeNode from 'three/src/nodes/gpgpu/ComputeNode.js';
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
import { mergePixelBounds, projectSnowTrail, type PixelBounds } from './snowDepthMath';
import { yieldToLoadingTask } from '@/global/utils/loadingScheduler';

const EVENT_VEC4_COUNT = MAX_SNOW_TRAIL_EVENTS * 2;
const WORKGROUP_SIZE = 8;

interface QueuedSnowBrushEvent extends SnowTrailEvent {
  readonly restore: boolean;
}

export class WebGpuSnowDepthBackend implements SnowDepthBackend {
  readonly kind = 'webgpu' as const;
  readonly preparation: Promise<void>;
  prepared = false;
  private disposed = false;

  private readonly textures: [StorageTexture, StorageTexture];
  private activeTextureIndex = 0;
  private readonly eventData = new Float32Array(EVENT_VEC4_COUNT * 4);
  private readonly eventAttribute = new StorageBufferAttribute(this.eventData, 4);
  private readonly eventStorage = storage(
    this.eventAttribute,
    'vec4',
    EVENT_VEC4_COUNT,
  ).toReadOnly();
  private readonly refillData: Uint32Array;
  private readonly refillAttribute: StorageBufferAttribute;
  private readonly refillStorage;
  private readonly trailQueue: QueuedSnowBrushEvent[] = [];
  private readonly dirtyRegion = new THREE.Box2();
  private readonly dirtyDestination = new THREE.Vector2();
  private readonly eventCountNode = uniform(0, 'uint');
  private readonly dirtyOriginNode = uniform(new THREE.Vector2());
  private readonly dirtySizeNode = uniform(new THREE.Vector2());
  private readonly activeCenterNode = uniform(new THREE.Vector3());
  private readonly activeRightNode = uniform(new THREE.Vector3());
  private readonly activeUpNode = uniform(new THREE.Vector3());
  private readonly nextCenterNode = uniform(new THREE.Vector3());
  private readonly nextRightNode = uniform(new THREE.Vector3());
  private readonly nextUpNode = uniform(new THREE.Vector3());
  private readonly brushNodes: [ComputeNode, ComputeNode];
  private readonly recenterNodes: [ComputeNode, ComputeNode];
  private readonly fillNodes: [ComputeNode, ComputeNode];
  private readonly refreshNodes: [ComputeNode, ComputeNode];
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
    this.textures = [this.createStorageTexture(), this.createStorageTexture()];
    this.refillData = new Uint32Array(Math.ceil(config.rtSize * config.rtSize / 4));
    this.refillData.fill(0xffffffff);
    this.refillAttribute = new StorageBufferAttribute(this.refillData, 1);
    this.refillStorage = storage(
      this.refillAttribute,
      'uint',
      this.refillData.length,
    ).toReadOnly();
    this.brushNodes = [
      this.createBrushNode(this.textures[0], this.textures[1]),
      this.createBrushNode(this.textures[1], this.textures[0]),
    ];
    this.recenterNodes = [
      this.createRecenterNode(this.textures[0], this.textures[1]),
      this.createRecenterNode(this.textures[1], this.textures[0]),
    ];
    this.fillNodes = [
      this.createFillNode(this.textures[0]),
      this.createFillNode(this.textures[1]),
    ];
    this.refreshNodes = [
      this.createRefreshNode(this.textures[0]),
      this.createRefreshNode(this.textures[1]),
    ];

    this.preparation = this.prepareComputePipelines();
    void this.preparation.catch(() => undefined);
  }

  get texture(): StorageTexture {
    return this.textures[this.activeTextureIndex];
  }

  activate(projection: SnowDepthProjection): void {
    this.activeProjection = cloneSnowDepthProjection(projection);
  }

  beginRecenter(
    activeProjection: SnowDepthProjection,
    nextProjection: SnowDepthProjection,
  ): boolean {
    this.flush();
    this.refillData.fill(0xffffffff);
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
    this.refillAttribute.clearUpdateRanges();
    this.refillAttribute.addUpdateRange(0, this.refillData.length);
    this.refillAttribute.needsUpdate = true;
    graphicsPerformanceCounters.recordBufferUpload(this.refillData.byteLength);
    this.flush();
    const { active, next } = pending;
    this.pendingRecenter = null;
    this.updateProjectionUniforms(active, next);
    this.dispatchFullTexture(this.recenterNodes[this.activeTextureIndex]);
    this.activeTextureIndex = this.activeTextureIndex === 0 ? 1 : 0;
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
    this.refillAttribute.clearUpdateRanges();
    this.refillAttribute.addUpdateRange(0, this.refillData.length);
    this.refillAttribute.needsUpdate = true;
    graphicsPerformanceCounters.recordBufferUpload(this.refillData.byteLength);
    this.dispatchFullTexture(this.refreshNodes[this.activeTextureIndex]);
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

    let dirtyBounds: PixelBounds | null = null;
    let eventCount = 0;
    for (const event of this.trailQueue) {
      const projected = projectSnowTrail(
        event,
        projection,
        this.config.rtSize,
        this.config.orthoHalfSize,
      );
      if (!projected) continue;

      const offset = eventCount * 8;
      this.eventData[offset] = projected.ax;
      this.eventData[offset + 1] = projected.ay;
      this.eventData[offset + 2] = projected.bx;
      this.eventData[offset + 3] = projected.by;
      this.eventData[offset + 4] = projected.radius;
      this.eventData[offset + 5] = projected.hardness;
      this.eventData[offset + 6] = event.restore ? 1 : 0;
      dirtyBounds = mergePixelBounds(dirtyBounds, projected);
      eventCount += 1;
    }
    this.trailQueue.length = 0;
    if (!dirtyBounds || eventCount === 0) return;

    this.eventAttribute.clearUpdateRanges();
    this.eventAttribute.addUpdateRange(0, eventCount * 8);
    this.eventAttribute.needsUpdate = true;
    this.eventCountNode.value = eventCount;
    this.dirtyOriginNode.value.set(dirtyBounds.xMin, dirtyBounds.yMin);
    this.dirtySizeNode.value.set(
      dirtyBounds.xMax - dirtyBounds.xMin + 1,
      dirtyBounds.yMax - dirtyBounds.yMin + 1,
    );

    const dispatchX = Math.ceil(this.dirtySizeNode.value.x / WORKGROUP_SIZE);
    const dispatchY = Math.ceil(this.dirtySizeNode.value.y / WORKGROUP_SIZE);
    const source = this.textures[this.activeTextureIndex];
    const target = this.textures[this.activeTextureIndex === 0 ? 1 : 0];
    this.renderer.compute(this.brushNodes[this.activeTextureIndex], [dispatchX, dispatchY, 1]);
    this.dirtyRegion.min.set(dirtyBounds.xMin, dirtyBounds.yMin);
    this.dirtyRegion.max.set(dirtyBounds.xMax + 1, dirtyBounds.yMax + 1);
    this.dirtyDestination.set(dirtyBounds.xMin, dirtyBounds.yMin);
    this.renderer.copyTextureToTexture(
      target,
      source,
      this.dirtyRegion,
      this.dirtyDestination,
    );
    graphicsPerformanceCounters.recordBufferUpload(eventCount * 8 * Float32Array.BYTES_PER_ELEMENT);
    graphicsPerformanceCounters.recordComputeDispatch();
  }

  dispose(): void {
    this.pendingRefresh = null;
    this.pendingRecenter = null;
    this.disposed = true;
    this.trailQueue.length = 0;
    for (const node of this.brushNodes) node.dispose();
    for (const node of this.recenterNodes) node.dispose();
    for (const node of this.fillNodes) node.dispose();
    for (const node of this.refreshNodes) node.dispose();
    for (const target of this.textures) target.dispose();
    this.activeProjection = null;
  }

  private createStorageTexture(): StorageTexture {
    const target = new StorageTexture(this.config.rtSize, this.config.rtSize);
    target.format = THREE.RGBAFormat;
    target.type = THREE.UnsignedByteType;
    target.minFilter = THREE.LinearFilter;
    target.magFilter = THREE.LinearFilter;
    target.generateMipmaps = false;
    (target as StorageTexture & { mipmapsAutoUpdate: boolean }).mipmapsAutoUpdate = false;
    target.colorSpace = THREE.NoColorSpace;
    return target;
  }

  private createFillNode(target: StorageTexture): ComputeNode {
    return Fn(() => {
      const inside = globalId.x.lessThan(uint(this.config.rtSize))
        .and(globalId.y.lessThan(uint(this.config.rtSize)));
      If(inside, () => {
        textureStore(target, ivec2(globalId.xy), vec4(1, 1, 1, 1)).toWriteOnly();
      });
    })().compute(1, [WORKGROUP_SIZE, WORKGROUP_SIZE, 1]).setName('Snow Depth Fill');
  }

  private createBrushNode(source: StorageTexture, target: StorageTexture): ComputeNode {
    return Fn(() => {
      const invocationInside = globalId.x.lessThan(uint(this.dirtySizeNode.x))
        .and(globalId.y.lessThan(uint(this.dirtySizeNode.y)));
      If(invocationInside, () => {
        const pixelCoord = ivec2(globalId.xy).add(ivec2(this.dirtyOriginNode));
        const pixelCenter = vec2(pixelCoord).add(0.5);
        const depth = textureLoad(source, pixelCoord).r.toVar();

        Loop(MAX_SNOW_TRAIL_EVENTS, ({ i }) => {
          If(uint(i).lessThan(this.eventCountNode), () => {
            const eventA = this.eventStorage.element(i.mul(2));
            const eventB = this.eventStorage.element(i.mul(2).add(1));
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

        textureStore(target, pixelCoord, vec4(depth, depth, depth, 1)).toWriteOnly();
      });
    })().compute(1, [WORKGROUP_SIZE, WORKGROUP_SIZE, 1]).setName('Snow Trail Brush');
  }

  private createRefreshNode(target: StorageTexture): ComputeNode {
    return Fn(() => {
      const size = uint(this.config.rtSize);
      const inside = globalId.x.lessThan(size).and(globalId.y.lessThan(size));
      If(inside, () => {
        const linearIndex = globalId.y.mul(size).add(globalId.x);
        const packed = this.refillStorage.element(linearIndex.shiftRight(uint(2)));
        const shift = linearIndex.bitAnd(uint(3)).mul(uint(8));
        const depth = float(packed.shiftRight(shift).bitAnd(uint(0xff))).div(255);
        textureStore(target, ivec2(globalId.xy), vec4(depth, depth, depth, 1)).toWriteOnly();
      });
    })().compute(1, [WORKGROUP_SIZE, WORKGROUP_SIZE, 1]).setName('Snow Depth Refresh');
  }

  private createRecenterNode(source: StorageTexture, target: StorageTexture): ComputeNode {
    const sourceNode = texture(source);
    return Fn(() => {
      const size = uint(this.config.rtSize);
      const invocationInside = globalId.x.lessThan(size).and(globalId.y.lessThan(size));
      If(invocationInside, () => {
        const pixelCoord = ivec2(globalId.xy);
        const local = vec2(globalId.xy)
          .add(0.5)
          .div(float(this.config.rtSize))
          .sub(0.5)
          .mul(float(this.config.orthoHalfSize * 2));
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
        const linearIndex = globalId.y.mul(size).add(globalId.x);
        const packed = this.refillStorage.element(linearIndex.shiftRight(uint(2)));
        const shift = linearIndex.bitAnd(uint(3)).mul(uint(8));
        const refillDepth = float(packed.shiftRight(shift).bitAnd(uint(0xff))).div(255);
        const reprojectedDepth = sourceNode.sample(oldUv.clamp(0, 1)).r;
        const depth = select(oldInside, reprojectedDepth, refillDepth);
        textureStore(target, pixelCoord, vec4(depth, depth, depth, 1)).toWriteOnly();
      });
    })().compute(1, [WORKGROUP_SIZE, WORKGROUP_SIZE, 1]).setName('Snow Depth Recenter');
  }

  private dispatchFullTexture(node: ComputeNode): void {
    const groups = Math.ceil(this.config.rtSize / WORKGROUP_SIZE);
    this.renderer.compute(node, [groups, groups, 1]);
    graphicsPerformanceCounters.recordComputeDispatch();
  }

  private async prepareComputePipelines(): Promise<void> {
    this.eventCountNode.value = 0;
    this.dirtyOriginNode.value.set(0, 0);
    this.dirtySizeNode.value.set(1, 1);
    // 생성자에서 한꺼번에 수행하던 8개 compute 준비를 프레임별 분산
    for (const node of [...this.fillNodes, ...this.brushNodes, ...this.recenterNodes, ...this.refreshNodes]) {
      await yieldToLoadingTask();
      await yieldToLoadingTask();
      if (this.disposed) return;
      if (this.fillNodes.includes(node)) {
        const groups = Math.ceil(this.config.rtSize / WORKGROUP_SIZE);
        await this.renderer.computeAsync(node, [groups, groups, 1]);
        graphicsPerformanceCounters.recordComputeDispatch(1);
      }
      else {
        await this.renderer.computeAsync(node, [1, 1, 1]);
        graphicsPerformanceCounters.recordComputeDispatch();
      }
    }
    this.prepared = true;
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

        const depth = Math.floor(SnowChunkStore.sample(worldX, worldY, worldZ) * 255);
        setPackedDepth(this.refillData, y * size + x, depth);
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
        const depth = Math.floor(SnowChunkStore.sample(worldX, worldY, worldZ) * 255);
        setPackedDepth(this.refillData, y * size + x, depth);
      }
    }

  }
}

function setPackedDepth(target: Uint32Array, index: number, depth: number): void {
  const packedIndex = index >>> 2;
  const shift = (index & 3) * 8;
  const mask = (0xff << shift) >>> 0;
  target[packedIndex] = (
    (target[packedIndex] & ~mask) | (THREE.MathUtils.clamp(depth, 0, 255) << shift)
  ) >>> 0;
}

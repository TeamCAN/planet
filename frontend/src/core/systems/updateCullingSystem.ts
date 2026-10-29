import type { World } from 'koota';
import * as THREE from 'three';
import { StaticSphereIndex } from '@/global/utils/staticSphereIndex';
import { recordCpuCounter } from '@/global/utils/cpuFrameProfiler';
import {
  Cullable,
  type CullingInsideBehavior,
  type CullingInstance,
  type CullingInstancedTarget,
  type CullingObjectTarget,
  type StaticCullingObjectTarget,
  type TransformTrackedCullingObjectTarget,
} from '@/core/traits/Cullable';

const _cameraWorldPosition = new THREE.Vector3();
const _cameraLocalPosition = new THREE.Vector3();
const _direction = new THREE.Vector3();
const _relativeMatrix = new THREE.Matrix4();
const _rootInverseMatrix = new THREE.Matrix4();
const _combinedMatrix = new THREE.Matrix4();
const _box = new THREE.Box3();
const _corner = new THREE.Vector3();
const _point = new THREE.Vector3();
const _frustum = new THREE.Frustum();
const _projectionView = new THREE.Matrix4();
const _worldSphere = new THREE.Sphere();
const _localFrustum = new THREE.Frustum();
const _localProjectionView = new THREE.Matrix4();
let clipNear = -1;
const _inverseLocalProjection = new THREE.Matrix4();
const _frustumCorner = new THREE.Vector3();
const CANDIDATE_FRUSTUM_MARGIN = 8;
interface ViewCandidates { candidates: number[]; candidateFrustum: THREE.Frustum | null }
interface InstanceIndex { tree: StaticSphereIndex<number>; views: WeakMap<THREE.Camera, ViewCandidates> }
const instanceIndices = new WeakMap<CullingInstancedTarget, InstanceIndex>();

interface CullingTargetOptions {
  readonly occluderRadius: number;
  readonly insideBehavior: CullingInsideBehavior;
  readonly isEnabled?: () => boolean;
  readonly frustumCulling?: boolean;
  readonly viewRole?: 'main' | 'shadow';
}

export function createGeometryCullingTarget(
  object: THREE.Object3D,
  coordinateRoot: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  options: CullingTargetOptions,
): StaticCullingObjectTarget {
  coordinateRoot.updateWorldMatrix(true, false);
  object.updateWorldMatrix(true, false);
  _rootInverseMatrix.copy(coordinateRoot.matrixWorld).invert();
  _relativeMatrix.multiplyMatrices(_rootInverseMatrix, object.matrixWorld);
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();

  return {
    kind: 'object',
    object,
    coordinateRoot,
    occluderRadius: options.occluderRadius,
    insideBehavior: options.insideBehavior,
    transformMode: 'static',
    localOccludeePoint: computeGeometryOccludeePoint(
      geometry,
      _relativeMatrix,
      options.occluderRadius,
    ),
    localBoundingSphere: options.frustumCulling && geometry.boundingSphere
      ? geometry.boundingSphere.clone().applyMatrix4(_relativeMatrix) : undefined,
    isEnabled: options.isEnabled ?? (() => true),
  };
}

export function createObjectCullingTarget(
  object: THREE.Object3D,
  coordinateRoot: THREE.Object3D,
  options: CullingTargetOptions,
): StaticCullingObjectTarget {
  coordinateRoot.updateWorldMatrix(true, false);
  object.updateWorldMatrix(true, true);
  _box.setFromObject(object);
  _rootInverseMatrix.copy(coordinateRoot.matrixWorld).invert();
  const points = _box.isEmpty() ? [] : createBoxCornerPoints(_box, _rootInverseMatrix);

  return {
    kind: 'object',
    object,
    coordinateRoot,
    occluderRadius: options.occluderRadius,
    insideBehavior: options.insideBehavior,
    transformMode: 'static',
    localOccludeePoint: computeOccludeePoint(points, options.occluderRadius),
    isEnabled: options.isEnabled ?? (() => true),
  };
}

export function createTransformTrackedCullingTarget(
  object: THREE.Object3D,
  coordinateRoot: THREE.Object3D,
  options: CullingTargetOptions,
): TransformTrackedCullingObjectTarget {
  coordinateRoot.updateWorldMatrix(true, false);
  object.updateWorldMatrix(true, true);

  const localBoundsPoints = createObjectLocalBoundsPoints(object);
  _rootInverseMatrix.copy(coordinateRoot.matrixWorld).invert();
  _relativeMatrix.multiplyMatrices(_rootInverseMatrix, object.matrixWorld);
  const transformedBoundsPoints = localBoundsPoints.map(
    (point) => point.clone().applyMatrix4(_relativeMatrix),
  );

  return {
    kind: 'object',
    object,
    coordinateRoot,
    occluderRadius: options.occluderRadius,
    insideBehavior: options.insideBehavior,
    transformMode: 'tracked',
    localOccludeePoint: computeOccludeePoint(transformedBoundsPoints, options.occluderRadius),
    isEnabled: options.isEnabled ?? (() => true),
    localBoundsPoints,
    transformedBoundsPoints,
    lastRelativeMatrix: _relativeMatrix.clone(),
  };
}

export function createInstancedCullingTarget(
  objects: readonly THREE.InstancedMesh[],
  coordinateRoot: THREE.Object3D,
  matrices: readonly THREE.Matrix4[],
  options: CullingTargetOptions,
): CullingInstancedTarget {
  _box.makeEmpty();
  for (const object of objects) {
    const geometry = object.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (geometry.boundingBox) _box.union(geometry.boundingBox);
  }
  if (_box.isEmpty() || objects.length === 0) {
    return {
      kind: 'instanced',
      objects,
      coordinateRoot,
      occluderRadius: options.occluderRadius,
      insideBehavior: options.insideBehavior,
      instances: [],
      viewRole: options.viewRole ?? (objects.some((object) => object.castShadow) ? 'shadow' : 'main'),
      isEnabled: options.isEnabled ?? (() => true),
      lastCameraPosition: new THREE.Vector3(Number.NaN, Number.NaN, Number.NaN),
      lastEnabled: undefined,
      lastDebugMainView: undefined,
      lastProjectionView: new THREE.Matrix4(),
      visibleIndices: [],
    };
  }
  const bounds = _box.clone();
  const boundsSphere = bounds.getBoundingSphere(new THREE.Sphere());

  coordinateRoot.updateWorldMatrix(true, false);
  objects[0].updateWorldMatrix(true, false);
  _rootInverseMatrix.copy(coordinateRoot.matrixWorld).invert();
  _relativeMatrix.multiplyMatrices(_rootInverseMatrix, objects[0].matrixWorld);

  const instances: CullingInstance[] = matrices.map((matrix) => {
    _combinedMatrix.multiplyMatrices(_relativeMatrix, matrix);
    const points = createBoxCornerPoints(bounds, _combinedMatrix);
    return {
      matrix: matrix.clone(),
      localOccludeePoint: computeOccludeePoint(points, options.occluderRadius),
      localBoundingSphere: createConservativeInstanceSphere(boundsSphere, _combinedMatrix),
    };
  });

  const target: CullingInstancedTarget = {
    kind: 'instanced',
    objects,
    coordinateRoot,
    occluderRadius: options.occluderRadius,
    insideBehavior: options.insideBehavior,
    instances,
    viewRole: options.viewRole ?? (objects.some((object) => object.castShadow) ? 'shadow' : 'main'),
    isEnabled: options.isEnabled ?? (() => true),
    lastCameraPosition: new THREE.Vector3(Number.NaN, Number.NaN, Number.NaN),
    lastEnabled: undefined,
    lastDebugMainView: undefined,
    lastProjectionView: new THREE.Matrix4(),
    visibleIndices: matrices.map((_, index) => index),
  };
  if (target.viewRole === 'main' && instances.length >= 128) {
    instanceIndices.set(target, { tree: new StaticSphereIndex(instances.map((_, i) => i), i => instances[i].localBoundingSphere), views: new WeakMap() });
  }
  return target;
}

export function updateCullingSystem(
  world: World,
  camera: THREE.Camera,
  coordinateRoot: THREE.Object3D,
  enabled = true,
  cameraLocalPosition?: THREE.Vector3,
  debugMainView = false,
  options: { readonly includeShadows?: boolean } = {},
): void {
  if (cameraLocalPosition) {
    _cameraLocalPosition.copy(cameraLocalPosition);
  } else {
    coordinateRoot.updateWorldMatrix(true, false);
    camera.getWorldPosition(_cameraWorldPosition);
    _cameraLocalPosition.copy(_cameraWorldPosition);
    coordinateRoot.worldToLocal(_cameraLocalPosition);
  }
  clipNear = camera.coordinateSystem === THREE.WebGPUCoordinateSystem ? 0 : -1;
  camera.updateWorldMatrix(true, false);
  _projectionView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _frustum.setFromProjectionMatrix(_projectionView, camera.coordinateSystem, camera.reversedDepth);
  coordinateRoot.updateWorldMatrix(true, false);

  world.query(Cullable).updateEach(([target]) => {
    if (target.coordinateRoot !== coordinateRoot) return;
    if (options.includeShadows === false && target.kind === 'instanced' && target.viewRole === 'shadow') return;

    if (!enabled) {
      if (target.kind === 'object') {
        if (target.localBoundingSphere && 'frustumCulled' in target.object) {
          (target.object as THREE.Mesh).frustumCulled = true;
        }
        target.object.visible = target.isEnabled();
      } else if (!target.isEnabled()) {
        for (const object of target.objects) object.frustumCulled = true;
        applyVisibleInstances(target, []);
        target.lastEnabled = false;
      } else {
        for (const object of target.objects) object.frustumCulled = true;
        applyVisibleInstances(target, target.instances.map((_, index) => index));
        target.lastEnabled = undefined;
      }
      return;
    }

    if (target.kind === 'object') {
      updateObjectTarget(target, _cameraLocalPosition, debugMainView);
      return;
    }

    updateInstancedTarget(target, _cameraLocalPosition, debugMainView, camera);
  });
}

function updateObjectTarget(target: CullingObjectTarget, cameraPosition: THREE.Vector3, debugMainView: boolean): void {
  if (target.localBoundingSphere && 'frustumCulled' in target.object) {
    (target.object as THREE.Mesh).frustumCulled = !debugMainView;
  }
  if (!target.isEnabled()) {
    target.object.visible = false;
    return;
  }

  if (target.transformMode === 'tracked') updateTrackedTransform(target);

  target.object.visible = getCullingVisibility(
    cameraPosition,
    target.localOccludeePoint,
    target.occluderRadius,
    target.insideBehavior,
  ) && (!target.localBoundingSphere || _frustum.intersectsSphere(
    _worldSphere.copy(target.localBoundingSphere).applyMatrix4(target.coordinateRoot.matrixWorld),
  ));
}

function updateInstancedTarget(
  target: CullingInstancedTarget,
  cameraPosition: THREE.Vector3,
  debugMainView: boolean,
  camera: THREE.Camera,
): void {
  for (const object of target.objects) object.frustumCulled = target.viewRole === 'shadow' || !debugMainView;
  const enabled = target.isEnabled();
  if (!enabled) {
    if (target.lastEnabled !== false) applyVisibleInstances(target, []);
    target.lastEnabled = false;
    return;
  }
  if (
    target.lastEnabled === true
    && target.lastDebugMainView === debugMainView
    && target.lastCameraPosition.distanceToSquared(cameraPosition) <= 1e-8
    && target.lastProjectionView.equals(_localProjectionView.multiplyMatrices(_projectionView, target.coordinateRoot.matrixWorld))
  ) return;
  target.lastEnabled = true;
  target.lastDebugMainView = debugMainView;
  target.lastCameraPosition.copy(cameraPosition);
  target.lastProjectionView.multiplyMatrices(_projectionView, target.coordinateRoot.matrixWorld);

  const visibleIndices: number[] = [];
  const applyMainFrustum = target.viewRole === 'main';
  let candidates: readonly number[] | undefined;
  if (applyMainFrustum && target.instances.length >= 128) {
    let indexed = instanceIndices.get(target);
    if (!indexed) {
      indexed = { tree: new StaticSphereIndex(target.instances.map((_, i) => i), i => target.instances[i].localBoundingSphere), views: new WeakMap() };
      instanceIndices.set(target, indexed);
    }
    // 메인·후방 카메라가 서로의 후보 영역을 덮어쓰지 않도록 분리
    let view = indexed.views.get(camera);
    if (!view) {
      view = { candidates: [], candidateFrustum: null };
      indexed.views.set(camera, view);
    }
    _rootInverseMatrix.copy(target.coordinateRoot.matrixWorld).invert();
    _localFrustum.copy(_frustum);
    _localFrustum.planes.forEach(plane => plane.applyMatrix4(_rootInverseMatrix));
    let indexVisited = 0;
    if (!view.candidateFrustum || !containsCurrentFrustum(view.candidateFrustum, target, cameraPosition)) {
      view.candidateFrustum = _localFrustum.clone();
      for (const plane of view.candidateFrustum.planes) plane.constant += CANDIDATE_FRUSTUM_MARGIN;
      indexed.tree.queryFrustum(view.candidateFrustum, view.candidates);
      indexVisited = indexed.tree.visited;
      recordCpuCounter('Culling index queries', 1);
    } else recordCpuCounter('Culling index cache hits', 1);
    candidates = view.candidates;
    recordCpuCounter('Culling index visited', indexVisited);
  }
  recordCpuCounter('Culling instance candidates', candidates?.length ?? target.instances.length);
  for (let candidate = 0; candidate < (candidates?.length ?? target.instances.length); candidate += 1) {
    const index = candidates ? candidates[candidate] : candidate;
    const instance = target.instances[index];
    if (getCullingVisibility(
      cameraPosition,
      instance.localOccludeePoint,
      target.occluderRadius,
      target.insideBehavior,
    ) && (!applyMainFrustum || _frustum.intersectsSphere(
      _worldSphere.copy(instance.localBoundingSphere).applyMatrix4(target.coordinateRoot.matrixWorld),
    ))) {
      visibleIndices.push(index);
    }
  }
  applyVisibleInstances(target, visibleIndices);
}

/** Reuse broad-phase candidates only when their padded volume contains the entire new view. */
function containsCurrentFrustum(cached: THREE.Frustum, target: CullingInstancedTarget, cameraPosition: THREE.Vector3): boolean {
  if (!cached.containsPoint(cameraPosition)) return false;
  _inverseLocalProjection.copy(target.lastProjectionView).invert();
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [clipNear, 1]) {
    _frustumCorner.set(x, y, z).applyMatrix4(_inverseLocalProjection);
    if (!Number.isFinite(_frustumCorner.lengthSq()) || !cached.containsPoint(_frustumCorner)) return false;
  }
  return true;
}

export function applyVisibleInstances(target: CullingInstancedTarget, visibleIndices: number[]): void {
  if (arraysEqual(target.visibleIndices, visibleIndices)) return;

  for (const object of target.objects) {
    let firstChanged = -1;
    let lastChanged = -1;
    for (let visibleIndex = 0; visibleIndex < visibleIndices.length; visibleIndex += 1) {
      if (target.visibleIndices[visibleIndex] !== visibleIndices[visibleIndex]) {
        object.setMatrixAt(visibleIndex, target.instances[visibleIndices[visibleIndex]].matrix);
        if (firstChanged < 0) firstChanged = visibleIndex;
        lastChanged = visibleIndex;
      }
    }
    object.count = visibleIndices.length;
    if (firstChanged >= 0) {
      const attribute = object.instanceMatrix;
      let start = firstChanged * 16;
      let end = (lastChanged + 1) * 16;
      // Three의 내부 인스턴스 버퍼가 원본 범위를 비우지 않으므로 미전송 변경을 한 범위로 병합
      for (const range of attribute.updateRanges) {
        start = Math.min(start, range.start);
        end = Math.max(end, range.start + range.count);
      }
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(start, end - start);
      attribute.needsUpdate = true;
    }
  }
  target.visibleIndices = visibleIndices;
}

function updateTrackedTransform(target: TransformTrackedCullingObjectTarget): void {
  target.object.updateWorldMatrix(true, false);
  _rootInverseMatrix.copy(target.coordinateRoot.matrixWorld).invert();
  _relativeMatrix.multiplyMatrices(_rootInverseMatrix, target.object.matrixWorld);
  if (target.lastRelativeMatrix.equals(_relativeMatrix)) return;

  for (let index = 0; index < target.localBoundsPoints.length; index += 1) {
    target.transformedBoundsPoints[index]
      .copy(target.localBoundsPoints[index])
      .applyMatrix4(_relativeMatrix);
  }
  target.localOccludeePoint.copy(computeOccludeePoint(
    target.transformedBoundsPoints,
    target.occluderRadius,
  ));
  target.lastRelativeMatrix.copy(_relativeMatrix);
}

function createObjectLocalBoundsPoints(object: THREE.Object3D): THREE.Vector3[] {
  _box.setFromObject(object);
  if (_box.isEmpty()) return [];

  _rootInverseMatrix.copy(object.matrixWorld).invert();
  return createBoxCornerPoints(_box, _rootInverseMatrix);
}

function createBoxCornerPoints(box: THREE.Box3, matrix: THREE.Matrix4): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  for (let xIndex = 0; xIndex < 2; xIndex += 1) {
    for (let yIndex = 0; yIndex < 2; yIndex += 1) {
      for (let zIndex = 0; zIndex < 2; zIndex += 1) {
        _corner.set(
          xIndex === 0 ? box.min.x : box.max.x,
          yIndex === 0 ? box.min.y : box.max.y,
          zIndex === 0 ? box.min.z : box.max.z,
        );
        points.push(_corner.clone().applyMatrix4(matrix));
      }
    }
  }
  return points;
}

function createConservativeInstanceSphere(sphere: THREE.Sphere, matrix: THREE.Matrix4): THREE.Sphere {
  const result = sphere.clone().applyMatrix4(matrix);
  result.radius += 1.5;
  return result;
}

function computeOccludeePoint(points: readonly THREE.Vector3[], radius: number): THREE.Vector3 {
  _direction.set(0, 0, 0);
  for (const point of points) _direction.add(point);
  if (_direction.lengthSq() <= 1e-12) return new THREE.Vector3();
  _direction.normalize();

  const radiusSquared = radius * radius;
  let maxMagnitude = radius;

  for (const point of points) {
    const magnitudeSquared = point.lengthSq();
    if (magnitudeSquared < radiusSquared) continue;

    const directionDot = point.dot(_direction);
    if (directionDot <= 0) continue;

    const crossSquared = Math.max(0, magnitudeSquared - directionDot * directionDot);
    const denominator = radius * directionDot
      - Math.sqrt(crossSquared) * Math.sqrt(Math.max(0, magnitudeSquared - radiusSquared));
    if (denominator <= 0) continue;

    const magnitude = (radius * magnitudeSquared) / denominator;
    if (magnitude > maxMagnitude) maxMagnitude = magnitude;
  }

  return _direction.clone().multiplyScalar(maxMagnitude);
}

function computeGeometryOccludeePoint(
  geometry: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
  radius: number,
): THREE.Vector3 {
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const center = geometry.boundingSphere?.center;
  if (!center) return new THREE.Vector3();

  _direction.copy(center).applyMatrix4(matrix);
  if (_direction.lengthSq() <= 1e-12) return new THREE.Vector3();
  _direction.normalize();

  const position = geometry.getAttribute('position');
  const radiusSquared = radius * radius;
  let maxMagnitude = radius;
  for (let index = 0; index < position.count; index += 1) {
    _point.set(
      position.getX(index),
      position.getY(index),
      position.getZ(index),
    ).applyMatrix4(matrix);

    const magnitudeSquared = _point.lengthSq();
    if (magnitudeSquared < radiusSquared) continue;

    const directionDot = _point.dot(_direction);
    if (directionDot <= 0) continue;

    const crossSquared = Math.max(0, magnitudeSquared - directionDot * directionDot);
    const denominator = radius * directionDot
      - Math.sqrt(crossSquared) * Math.sqrt(Math.max(0, magnitudeSquared - radiusSquared));
    if (denominator <= 0) continue;

    const magnitude = (radius * magnitudeSquared) / denominator;
    if (magnitude > maxMagnitude) maxMagnitude = magnitude;
  }

  return _direction.clone().multiplyScalar(maxMagnitude);
}

function getCullingVisibility(
  camera: THREE.Vector3,
  occludee: THREE.Vector3,
  radius: number,
  insideBehavior: CullingInsideBehavior,
): boolean {
  const cameraMagnitudeSquared = camera.lengthSq();
  const radiusSquared = radius * radius;
  if (cameraMagnitudeSquared <= radiusSquared) return insideBehavior === 'show';

  const occludeeMagnitudeSquared = occludee.lengthSq();
  if (occludeeMagnitudeSquared < radiusSquared) return false;

  const cameraDotOccludee = camera.dot(occludee);
  if (cameraDotOccludee >= radiusSquared) return true;

  const difference = cameraDotOccludee - radiusSquared;
  return difference * difference
    <= (cameraMagnitudeSquared - radiusSquared) * (occludeeMagnitudeSquared - radiusSquared);
}

function arraysEqual(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

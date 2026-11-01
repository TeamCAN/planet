import { Frustum, Matrix4, Sphere, Vector3, type Camera, type Group, type Mesh, type Object3D } from 'three';

export interface RemoteAvatarVisualState {
  visible: boolean;
  animationInterval: number;
}
interface Avatar {
  root: Group;
  active: () => boolean;
  state: RemoteAvatarVisualState;
  details: Object3D[];
  labels: Object3D[];
  shadows: Mesh[];
  detailed: boolean;
  labelled: boolean;
  shadowed: boolean;
  lastRearSeen: number;
  getPosition?: () => Vector3 | undefined;
}
const avatars = new Set<Avatar>();
let enabled = true;
const frustum = new Frustum(), projection = new Matrix4(), cameraPosition = new Vector3();
const sphere = new Sphere(), segment = new Vector3(), closest = new Vector3();
const CORE_RADIUS = 400; // Conservative solid core inside both radius-500 gameplay planets.
const FRUSTUM_PADDING = 7; // Includes hats, stun stars, motion and the screen-edge guard band.

/** A shrunken core ensures a whole padded avatar is behind the planet before hiding it. */
export function avatarBehindPlanet(camera: Vector3, position: Vector3, padding = FRUSTUM_PADDING): boolean {
  const radius = CORE_RADIUS - padding;
  if (camera.lengthSq() <= CORE_RADIUS * CORE_RADIUS || position.lengthSq() <= CORE_RADIUS * CORE_RADIUS) return false;
  segment.subVectors(position, camera);
  const lengthSq = segment.lengthSq();
  if (!lengthSq) return false;
  const t = -camera.dot(segment) / lengthSq;
  if (t <= 0 || t >= 1) return false;
  closest.copy(camera).addScaledVector(segment, t);
  return closest.lengthSq() < radius * radius;
}

export function avatarDistancePolicy(distanceSq: number, detailed: boolean, shadowed: boolean) {
  return {
    detailed: distanceSq < (detailed ? 90 : 75) ** 2,
    shadowed: distanceSq < (shadowed ? 55 : 45) ** 2,
  };
}

export function avatarLabelVisible(distanceSq: number, labelled: boolean) {
  return distanceSq < (labelled ? 225 : 187.5) ** 2;
}

export function registerRemoteAvatar(root: Group, active: () => boolean, state: RemoteAvatarVisualState, getPosition?: () => Vector3 | undefined) {
  const details: Object3D[] = [], labels: Object3D[] = [], shadows: Mesh[] = [];
  root.traverse(object => {
    if (object.userData.remoteAvatarDetail) details.push(object);
    if (object.userData.remoteAvatarLabel) labels.push(object);
    if ((object as Mesh).isMesh && (object.castShadow || object.userData.remoteAvatarShadow)) shadows.push(object as Mesh);
  });
  const avatar: Avatar = { root, active, state, details, labels, shadows, detailed: true, labelled: true, shadowed: true, lastRearSeen: -Infinity, getPosition };
  // An inactive landing/preparation tree may reuse a previously culled avatar.
  // Restore its visual flags so GPU preparation can see every material again.
  if (!active()) {
    root.visible = true;
    for (const detail of details) detail.visible = true;
    for (const label of labels) label.visible = true;
    for (const mesh of shadows) mesh.castShadow = true;
    state.visible = true;
    state.animationInterval = 0;
  }
  avatars.add(avatar);
  return () => { avatars.delete(avatar); };
}

function prepare(camera: Camera) {
  camera.updateWorldMatrix(true, false);
  cameraPosition.setFromMatrixPosition(camera.matrixWorld);
  projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(projection, camera.coordinateSystem, camera.reversedDepth);
}
function apply(avatar: Avatar, rear: boolean, now: number) {
  if (!avatar.active()) return;
  // Gameplay interpolation already computed world-space positions; avoid walking every avatar's ancestors again.
  const position = avatar.getPosition?.();
  if (position) sphere.center.copy(position);
  else avatar.root.getWorldPosition(sphere.center);
  sphere.radius = FRUSTUM_PADDING;
  const distanceSq = sphere.center.distanceToSquared(cameraPosition);
  const occluded = avatarBehindPlanet(cameraPosition, sphere.center);
  const inView = !occluded && frustum.intersectsSphere(sphere);
  const policy = avatarDistancePolicy(distanceSq, avatar.detailed, avatar.shadowed);
  const labelled = avatarLabelVisible(distanceSq, avatar.labelled);
  const shadowed = !rear && avatar.shadows.length > 0 && !occluded && policy.shadowed;
  avatar.root.visible = inView || shadowed;
  for (const detail of avatar.details) detail.visible = inView && policy.detailed;
  for (const label of avatar.labels) label.visible = inView && labelled;
  for (const mesh of avatar.shadows) mesh.castShadow = shadowed;
  if (rear) {
    if (inView) avatar.lastRearSeen = now;
  } else {
    avatar.detailed = policy.detailed;
    avatar.labelled = labelled;
    avatar.shadowed = policy.shadowed;
    avatar.state.visible = inView || now - avatar.lastRearSeen < 150;
    // Near offscreen casters keep a low-rate animated shadow; gameplay poses still run every frame.
    avatar.state.animationInterval = avatar.state.visible ? 0 : shadowed ? 1 / 15 : Infinity;
  }
}

/** Run after camera/pose updates, before the main render. Physics and peer registries are untouched. */
export function updateRemoteAvatarCulling(camera: Camera) {
  if (!enabled) return;
  prepare(camera);
  const now = performance.now();
  for (const avatar of avatars) apply(avatar, false, now);
}

/** The mirror temporarily owns visual flags and always restores the main view, including on failure. */
export function withRemoteAvatarCulling<T>(camera: Camera, render: () => T): T {
  if (!enabled) return render();
  prepare(camera);
  const restores: (() => void)[] = [];
  const now = performance.now();
  for (const avatar of avatars) {
    if (!avatar.active()) continue;
    const visible = avatar.root.visible;
    const details = avatar.details.map(object => object.visible);
    const labels = avatar.labels.map(object => object.visible);
    const shadows = avatar.shadows.map(object => object.castShadow);
    restores.push(() => {
      avatar.root.visible = visible;
      avatar.details.forEach((object, index) => { object.visible = details[index]; });
      avatar.labels.forEach((object, index) => { object.visible = labels[index]; });
      avatar.shadows.forEach((object, index) => { object.castShadow = shadows[index]; });
    });
    apply(avatar, true, now);
  }
  try { return render(); }
  finally { restores.forEach(restore => restore()); }
}

/** Controlled A/B harness override; gameplay always starts with culling enabled. */
export function setRemoteAvatarCullingEnabled(value: boolean) {
  enabled = value;
  if (value) return;
  for (const avatar of avatars) {
    avatar.root.visible = true;
    avatar.state.visible = true;
    avatar.state.animationInterval = 0;
    for (const detail of avatar.details) detail.visible = true;
    for (const label of avatar.labels) label.visible = true;
    for (const mesh of avatar.shadows) mesh.castShadow = true;
  }
}

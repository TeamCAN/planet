import { Camera, Object3D, Scene, type LightShadow } from 'three';
import { prepareGameplayObjects, prepareGameplayViews, type PreparationView } from './gameplayPreparation';

export const LANDING_FRAME_NAMES = ['landing-planet-placement', 'landing-planet-spin', 'landing-planet-content'];

/** All mutations are restored synchronously, even when the GPU fence is async. */
export function withLandingSceneView<T>(scene: Scene, render: () => T, revealObjects = true, revealGameplayObjects = false): T {
  const frames = LANDING_FRAME_NAMES.map((name) => scene.getObjectByName(name))
    .filter((object): object is Object3D => Boolean(object));
  const transforms = frames.map((object) => ({
    object, position: object.position.clone(), quaternion: object.quaternion.clone(), scale: object.scale.clone(),
  }));
  const visibility: { object: Object3D; visible: boolean; frustumCulled: boolean }[] = [];
  const gameplayObjects = new Set<Object3D>();
  const shadows: { shadow: LightShadow; intensity: number }[] = [];
  scene.traverse((object) => {
    const gameplayObject = revealGameplayObjects && (object.userData.prepareForGameplay === true
      || (object.parent !== null && gameplayObjects.has(object.parent)));
    if (gameplayObject) gameplayObjects.add(object);
    if (revealObjects && (object.name === 'local-player-visual' || object.name === 'local-player-dissolve' || object.name === 'item-field' || object.userData.snowShellSubchunk !== undefined
      || (gameplayObject && !(object as Object3D & { isLight?: boolean }).isLight))) {
      visibility.push({ object, visible: object.visible, frustumCulled: object.frustumCulled });
      object.visible = true;
      if (gameplayObject && 'geometry' in object) object.frustumCulled = false;
    }
    const shadow = (object as Object3D & { shadow?: LightShadow }).shadow;
    if (object.castShadow && shadow) {
      shadows.push({ shadow, intensity: shadow.intensity });
      shadow.intensity = 1;
      shadow.needsUpdate = true;
    }
  });
  try {
    for (const { object } of transforms) {
      object.position.set(0, 0, 0);
      object.quaternion.identity();
      object.scale.setScalar(1);
    }
    scene.updateMatrixWorld(true);
    return render();
  } finally {
    for (const { object, position, quaternion, scale } of transforms) {
      object.position.copy(position);
      object.quaternion.copy(quaternion);
      object.scale.copy(scale);
    }
    for (const { object, visible, frustumCulled } of visibility) {
      object.visible = visible;
      object.frustumCulled = frustumCulled;
    }
    for (const { shadow, intensity } of shadows) {
      shadow.intensity = intensity;
      shadow.needsUpdate = true;
    }
    scene.updateMatrixWorld(true);
  }
}

export function withCameraView<T>(camera: Camera, view: Camera, operation: () => T): T {
  const position = camera.position.clone();
  const quaternion = camera.quaternion.clone();
  const up = camera.up.clone();
  camera.position.copy(view.position);
  camera.quaternion.copy(view.quaternion);
  camera.up.copy(view.up);
  camera.updateMatrixWorld(true);
  try { return operation(); }
  finally {
    camera.position.copy(position);
    camera.quaternion.copy(quaternion);
    camera.up.copy(up);
    camera.updateMatrixWorld(true);
  }
}

export function isLandingPlayerPrepared(scene: Scene): boolean {
  return scene.getObjectByName('local-player-visual')?.userData.loadingPrepared === true;
}

export interface LandingPreparationRenderer {
  shadowMap: { needsUpdate: boolean };
}

export async function prepareLandingScene(
  scene: Scene,
  camera: Camera,
  renderer: LandingPreparationRenderer,
  renderView: (scene: Scene, camera: Camera) => Promise<void>,
  withView: PreparationView = operation => operation(),
  isCancelled: () => boolean = () => false,
): Promise<void> {
  // Include dormant pools in the final main/rear views, after their bounded
  // object preparation. Ordinary terrain batches keep their existing scope.
  const gameplayView: PreparationView = operation => withView(() => withLandingSceneView(scene, operation, true, true));
  await prepareGameplayObjects(scene, camera, gameplayView, isCancelled);
  if (isCancelled()) return;
  type CsmFrame = {
    camera: Camera | null;
    updateFrustums: () => void;
    lights?: { shadow?: LightShadow | null }[];
  };
  const csmFrames: { node: CsmFrame; camera: Camera | null }[] = [];
  scene.traverse((object) => {
    const shadow = (object as Object3D & { shadow?: LightShadow & { shadowNode?: CsmFrame } }).shadow;
    const node = shadow?.shadowNode;
    if (node && typeof node.updateFrustums === 'function') csmFrames.push({ node, camera: node.camera });
  });
  try {
    renderer.shadowMap.needsUpdate = true;
    let fence: Promise<void>;
    const shadowStates: { shadow: LightShadow; needsUpdate: boolean }[] = [];
    try {
      for (const { node } of csmFrames) { node.camera = camera; node.updateFrustums(); }
      const shadows = new Set<LightShadow>();
      scene.traverse((object) => {
        const shadow = (object as Object3D & { shadow?: LightShadow }).shadow;
        if (object.castShadow && shadow) shadows.add(shadow);
      });
      for (const { node } of csmFrames) {
        for (const light of node.lights ?? []) {
          if (light.shadow) shadows.add(light.shadow);
        }
      }
      for (const shadow of shadows) {
        shadowStates.push({ shadow, needsUpdate: shadow.needsUpdate });
        shadow.needsUpdate = true;
      }
      fence = gameplayView(() => renderView(scene, camera));
    } finally {
      for (const { shadow, needsUpdate } of shadowStates) shadow.needsUpdate = needsUpdate;
      for (const { node, camera: originalCamera } of csmFrames) { node.camera = originalCamera; node.updateFrustums(); }
    }
    await fence;
    if (!isCancelled()) await prepareGameplayViews(scene, camera, gameplayView, isCancelled);
  } finally {
    // The next normal frame must restore the preview's shadow map.
    renderer.shadowMap.needsUpdate = true;
  }
}

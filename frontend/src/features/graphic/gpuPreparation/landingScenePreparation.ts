import { Camera, DirectionalLight, Object3D, Scene } from 'three';

export const LANDING_FRAME_NAMES = ['landing-planet-placement', 'landing-planet-spin', 'landing-planet-content'];

/** All mutations are restored synchronously, even when the GPU fence is async. */
export function withLandingSceneView<T>(scene: Scene, render: () => T): T {
  const frames = LANDING_FRAME_NAMES.map((name) => scene.getObjectByName(name))
    .filter((object): object is Object3D => Boolean(object));
  const transforms = frames.map((object) => ({
    object, position: object.position.clone(), quaternion: object.quaternion.clone(), scale: object.scale.clone(),
  }));
  const visibility: { object: Object3D; visible: boolean }[] = [];
  const culling: { object: Object3D; enabled: boolean }[] = [];
  const shadows: { light: DirectionalLight; intensity: number }[] = [];
  scene.traverse((object) => {
    if (object.name === 'local-player-visual' || object.name === 'local-player-dissolve' || object.userData.snowShellSubchunk !== undefined) {
      visibility.push({ object, visible: object.visible });
      object.visible = true;
    }
    if ('geometry' in object) {
      culling.push({ object, enabled: object.frustumCulled });
      object.frustumCulled = false;
    }
    if (object instanceof DirectionalLight && object.castShadow) {
      shadows.push({ light: object, intensity: object.shadow.intensity });
      object.shadow.intensity = 1;
      object.shadow.needsUpdate = true;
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
    for (const { object, visible } of visibility) object.visible = visible;
    for (const { object, enabled } of culling) object.frustumCulled = enabled;
    for (const { light, intensity } of shadows) {
      light.shadow.intensity = intensity;
      light.shadow.needsUpdate = true;
    }
    scene.updateMatrixWorld(true);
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
): Promise<void> {
  try {
    renderer.shadowMap.needsUpdate = true;
    await withLandingSceneView(scene, () => renderView(scene, camera));
  } finally {
    // The next normal frame must restore the preview's shadow map.
    renderer.shadowMap.needsUpdate = true;
  }
}

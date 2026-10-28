import * as THREE from 'three';
import { scheduleLoadingTask } from '@/global/utils/loadingScheduler';

export function prepareInvisiblePlayerReveal(
  playerRoot: THREE.Object3D,
  dissolveRoot: THREE.Object3D,
  onReady: () => void,
  getRootVisibility?: () => boolean,
) {
  const originalRootVisibility = playerRoot.visible;
  const originalDissolveVisibility = dissolveRoot.visible;
  const originalScales = new Map<THREE.Object3D, THREE.Vector3>();
  const originalWarmupFlags = new Map<THREE.Object3D, unknown>();
  const hiddenLights = new Map<THREE.Light, boolean>();
  dissolveRoot.traverse(object => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
      originalScales.set(object, object.scale.clone());
      originalWarmupFlags.set(object, object.userData.spawnWarmup);
      object.userData.spawnWarmup = true;
      object.scale.setScalar(0);
    } else if (object instanceof THREE.Light) {
      hiddenLights.set(object, object.visible);
      object.visible = false;
    }
  });
  const restore = () => {
    // Spawn resolution can change visibility while the two-frame warmup runs.
    playerRoot.visible = getRootVisibility ? getRootVisibility() : originalRootVisibility;
    dissolveRoot.visible = originalDissolveVisibility;
    originalScales.forEach((scale, object) => object.scale.copy(scale));
    originalWarmupFlags.forEach((flag, object) => {
      if (flag === undefined) delete object.userData.spawnWarmup;
      else object.userData.spawnWarmup = flag;
    });
    hiddenLights.forEach((visible, light) => { light.visible = visible; });
  };
  playerRoot.visible = true;
  dissolveRoot.visible = true;
  let completed = false;
  let cancelSecond = () => {};
  const cancelFirst = scheduleLoadingTask(() => {
    cancelSecond = scheduleLoadingTask(() => {
      restore();
      dissolveRoot.visible = false;
      completed = true;
      onReady();
    });
  });
  return () => {
    cancelFirst();
    cancelSecond();
    if (!completed) restore();
  };
}

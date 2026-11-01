import type { World } from 'koota';
import type { Camera, Object3D } from 'three';
import { Cullable } from '@/core/traits/Cullable';
import { applyVisibleInstances, updateCullingSystem } from '@/core/systems/updateCullingSystem';
import { withRemoteAvatarCulling } from '@/features/player/remoteAvatarCulling';
import { withViewVisualBatches } from '@/features/graphic/viewVisualBatches';
import { isObjectHierarchyVisible } from '@/global/utils/objectHierarchyVisible';

/** The rear view owns temporary visibility; main-view buffers and caches survive even a render failure. */
export function withRearViewCulling(world: World, camera: Camera, render: () => void) {
  const restore: (() => void)[] = [];
  const roots = new Set<Object3D>();
  const visibility = new Map<Object3D, boolean>();
  world.query(Cullable).updateEach(([target]) => {
    // 후방 패스에서 갱신하지 않는 그림자 프록시의 검사·복원 생략
    if (target.kind === 'instanced' && target.viewRole === 'shadow') return;
    let visible = visibility.get(target.coordinateRoot);
    if (visible === undefined) {
      visible = isObjectHierarchyVisible(target.coordinateRoot);
      visibility.set(target.coordinateRoot, visible);
    }
    if (!visible) return;
    roots.add(target.coordinateRoot);
    if (target.kind === 'object') {
      const visible = target.object.visible, frustumCulled = target.object.frustumCulled;
      restore.push(() => { target.object.visible = visible; target.object.frustumCulled = frustumCulled; });
    } else {
      const indices = target.visibleIndices;
      const position = target.lastCameraPosition.clone(), projection = target.lastProjectionView.clone();
      const enabled = target.lastEnabled, debug = target.lastDebugMainView;
      const frustumFlags = target.objects.map(object => object.frustumCulled);
      restore.push(() => {
        applyVisibleInstances(target, indices);
        target.lastCameraPosition.copy(position); target.lastProjectionView.copy(projection);
        target.lastEnabled = enabled; target.lastDebugMainView = debug;
        target.objects.forEach((object, index) => { object.frustumCulled = frustumFlags[index]; });
      });
    }
  });
  try {
    for (const root of roots) updateCullingSystem(world, camera, root, true, undefined, false, { includeShadows: false });
    withRemoteAvatarCulling(camera, () => withViewVisualBatches(camera, render));
  } finally {
    restore.forEach(operation => operation());
  }
}

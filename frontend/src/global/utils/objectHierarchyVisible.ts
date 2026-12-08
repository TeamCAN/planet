import type { Object3D } from 'three';

/** R3F frame callbacks also run beneath hidden resident scene trees. */
export function isObjectHierarchyVisible(object: Object3D): boolean {
  for (let ancestor: Object3D | null = object; ancestor; ancestor = ancestor.parent) {
    if (!ancestor.visible) return false;
  }
  return true;
}

import { Object3D, Scene } from 'three';

export function withGameplayBackground<T>(scene: Scene, celestialScene: Scene, operation: () => T): T {
  const gameplay = scene.getObjectByName('gameplay-background');
  const lobby = scene.getObjectByName('lobby-background');
  const celestial = celestialScene.getObjectByName('gameplay-celestials');
  const changes: { object: Object3D; visible: boolean }[] = [];
  const set = (object: Object3D | undefined, visible: boolean) => {
    if (!object) return;
    changes.push({ object, visible: object.visible });
    object.visible = visible;
  };
  set(gameplay, true);
  set(lobby, false);
  set(scene.getObjectByName('lobby-moon-light'), false);
  // Light IDs are part of Three's shader cache key. This fill light disappears
  // on entry; leaving it in prewarm invalidates every prepared world material.
  set(scene.getObjectByName('planet-select-camera-fill'), false);
  set(celestial, true);
  celestial?.children.forEach((object) => set(object, true));
  try { return operation(); }
  finally { changes.forEach(({ object, visible }) => { object.visible = visible; }); }
}

export function isGameplayBackgroundObject(object: Object3D): boolean {
  for (let parent: Object3D | null = object; parent; parent = parent.parent) {
    if (parent.name === 'gameplay-background') return true;
  }
  return false;
}

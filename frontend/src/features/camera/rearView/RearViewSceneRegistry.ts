import { Mesh, type Object3D, type LightShadow, type Material, type Scene } from 'three';
import { WaterNodeMaterial } from '@/features/graphic/materials/WaterMaterial';
import { beginCpuSection, endCpuSection, recordCpuCounter } from '@/global/utils/cpuFrameProfiler';

/** Rebuild candidate lists only when the scene hierarchy changes. */
export class RearViewSceneRegistry {
  private scene: Scene | null = null;
  private dirty = true;
  private watched: Object3D[] = [];
  readonly excluded: Object3D[] = [];
  readonly shadows: LightShadow[] = [];
  private readonly waterMeshes: Mesh[] = [];
  private readonly invalidate = () => { this.dirty = true; };

  refresh(scene: Scene): void {
    if (this.scene === scene && !this.dirty) return;
    const scope = beginCpuSection('Rear registry rebuild');
    try {
      this.dispose();
      this.scene = scene;
      scene.traverse(object => {
        this.watched.push(object);
        object.addEventListener('childadded', this.invalidate);
        object.addEventListener('childremoved', this.invalidate);
        if (object.userData.excludeFromRearView) this.excluded.push(object);
        const shadow = (object as Object3D & { shadow?: LightShadow }).shadow;
        if (shadow) this.shadows.push(shadow);
        const mesh = object as Mesh;
        if (mesh.isMesh && this.materials(mesh).some(material => material instanceof WaterNodeMaterial)) this.waterMeshes.push(mesh);
      });
      this.dirty = false;
      recordCpuCounter('Rear registry objects rebuilt', this.watched.length);
    } finally { endCpuSection(scope); }
  }

  waterMaterials(): Set<WaterNodeMaterial> {
    const materials = new Set<WaterNodeMaterial>();
    for (const mesh of this.waterMeshes) {
      for (const material of this.materials(mesh)) {
        if (material instanceof WaterNodeMaterial) materials.add(material);
      }
    }
    return materials;
  }

  private materials(mesh: Mesh): Material[] {
    return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  }

  dispose(): void {
    for (const object of this.watched) {
      object.removeEventListener('childadded', this.invalidate);
      object.removeEventListener('childremoved', this.invalidate);
    }
    this.watched.length = this.excluded.length = this.shadows.length = this.waterMeshes.length = 0;
    this.scene = null;
    this.dirty = true;
  }
}

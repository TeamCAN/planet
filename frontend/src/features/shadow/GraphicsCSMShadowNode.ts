import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { PCFSoftShadowFilter } from 'three/tsl';
import { Vector3, type DirectionalLight, type LightShadow, type OrthographicCamera, type NodeFrame } from 'three/webgpu';
import type { GraphicsValues } from '@/features/graphic/settings/types';
import { applyShadowCasterLayers } from './shadowLayers';

export class GraphicsCSMShadowNode extends CSMShadowNode {
  private disposed = false;
  private readonly settings: GraphicsValues['shadows'];
  private shadowUpdatesActive = true;
  private refreshAllShadows = true;
  private readonly retainedCascadePositions: { light: Vector3; target: Vector3 }[] = [];
  private vegetationCascades = Infinity;

  setVegetationShadowCascades(count: number): void {
    if (count === this.vegetationCascades) return;
    this.vegetationCascades = count;
    this.lights.forEach((light, index) => {
      if (light.shadow) applyShadowCasterLayers(light.shadow.camera, index, count);
    });
  }

  setShadowUpdatesActive(active: boolean, refreshAll = active): void {
    this.shadowUpdatesActive = active;
    this.refreshAllShadows = refreshAll;
    this.lights.forEach((light, index) => {
      if (!light.shadow) return;
      light.shadow.autoUpdate = false;
      light.shadow.needsUpdate = active && (index === 0 || refreshAll);
    });
  }

  constructor(light: DirectionalLight, settings: GraphicsValues['shadows']) {
    super(light, { cascades: settings.cascades, maxFar: settings.maxDistance, mode: 'practical' });
    this.settings = settings;
    // 갱신 시점이 다른 캐스케이드의 그림자 혼합 방지
    this.fade = false;
  }

  override updateBefore(frame: NodeFrame): void {
    // 정지한 map의 좌표와 일치하도록 휴면 중 cascade light와 camera 위치도 유지
    if (!this.shadowUpdatesActive || frame.camera?.userData.skipShadowUpdates) return;
    // The near map follows animated characters every frame. Far maps can retain
    // their previous capture, including the light transforms used for sampling.
    if (!this.refreshAllShadows) {
      for (let index = 1; index < this.lights.length; index++) {
        const pose = this.retainedCascadePositions[index] ??= { light: new Vector3(), target: new Vector3() };
        pose.light.copy(this.lights[index].position); pose.target.copy(this.lights[index].target.position);
      }
    }
    super.updateBefore(frame);
    if (!this.refreshAllShadows) {
      for (let index = 1; index < this.lights.length; index++) {
        const pose = this.retainedCascadePositions[index];
        this.lights[index].position.copy(pose.light); this.lights[index].target.position.copy(pose.target);
      }
    }
  }

  override updateFrustums(): void {
    if (!this.mainFrustum) return;
    super.updateFrustums();
    // r182 지연 초기화 중 첫 shadow target 생성 전에 cascade 설정 반영
    this.lights.forEach((light, index) => {
      if (!light.shadow) return;
      const shadow = light.shadow as LightShadow & { filterNode?: typeof PCFSoftShadowFilter };
      shadow.camera.name = `planet-csm-shadow-${index}`;
      shadow.autoUpdate = false;
      shadow.needsUpdate = this.shadowUpdatesActive && (index === 0 || this.refreshAllShadows);
      const size = this.settings.mapSizes[index];
      shadow.mapSize.set(size, size);
      const camera = shadow.camera as OrthographicCamera;
      const worldUnitsPerTexel = (camera.right - camera.left) / size;
      shadow.bias = this.light.shadow!.bias * (index + 1);
      shadow.normalBias = Math.max(this.light.shadow!.normalBias, worldUnitsPerTexel * 1.5);
      applyShadowCasterLayers(shadow.camera, index, this.vegetationCascades);
      shadow.filterNode = PCFSoftShadowFilter;
    });
  }

  override dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    // r182 CSM의 개별 shadow node 해제 누락 및 미부착 light 정리 보완
    const nodes = (this as unknown as { _shadowNodes: { dispose: () => void }[] })._shadowNodes;
    nodes.forEach((node) => node.dispose());
    nodes.length = 0;
    this.lights.forEach((light) => {
      light.target.removeFromParent();
      light.removeFromParent();
    });
    this.lights.length = 0;
    super.dispose();
  }
}

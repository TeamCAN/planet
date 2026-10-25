import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { PCFSoftShadowFilter } from 'three/tsl';
import type { DirectionalLight, LightShadow, OrthographicCamera, NodeFrame } from 'three/webgpu';
import type { GraphicsValues } from '@/features/graphic/settings/types';
import { VEGETATION_RENDER_LAYER, WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';
import { NEAR_SHADOW_ONLY_LAYER, SHADOW_ONLY_LAYER } from './shadowLayers';

export class GraphicsCSMShadowNode extends CSMShadowNode {
  private disposed = false;
  private readonly settings: GraphicsValues['shadows'];
  private shadowUpdatesActive = true;

  setShadowUpdatesActive(active: boolean): void {
    this.shadowUpdatesActive = active;
    this.lights.forEach((light) => {
      if (!light.shadow) return;
      light.shadow.autoUpdate = false;
      light.shadow.needsUpdate = active;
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
    super.updateBefore(frame);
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
      shadow.needsUpdate = this.shadowUpdatesActive;
      const size = this.settings.mapSizes[index];
      shadow.mapSize.set(size, size);
      const camera = shadow.camera as OrthographicCamera;
      const worldUnitsPerTexel = (camera.right - camera.left) / size;
      shadow.bias = this.light.shadow!.bias * (index + 1);
      shadow.normalBias = Math.max(this.light.shadow!.normalBias, worldUnitsPerTexel * 1.5);
      shadow.camera.layers.enable(WATER_DEPTH_EXCLUDED_LAYER);
      shadow.camera.layers.enable(SHADOW_ONLY_LAYER);
      if (index < 2) shadow.camera.layers.enable(VEGETATION_RENDER_LAYER);
      else shadow.camera.layers.disable(VEGETATION_RENDER_LAYER);
      if (index === 0) shadow.camera.layers.enable(NEAR_SHADOW_ONLY_LAYER);
      else shadow.camera.layers.disable(NEAR_SHADOW_ONLY_LAYER);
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

import {
  Color, ColorManagement, Group, HalfFloatType, Mesh, NoToneMapping, OrthographicCamera, PlaneGeometry,
  RenderTarget, Scene, Vector2, Vector4, type LightShadow, type Object3D,
} from 'three';
import { MeshBasicNodeMaterial, type WebGPURenderer } from 'three/webgpu';
import { output, renderOutput, texture, uv } from 'three/tsl';
import {
  createRearViewCamera, getRearViewRect, REAR_VIEW_INTERVAL_MS,
  REAR_VIEW_TARGET_HEIGHT, REAR_VIEW_TARGET_WIDTH,
} from './rearViewCamera';
import { getRearViewPresentation, type RearViewPresentation } from './rearViewPresentation';
import { RearViewSceneRegistry } from './RearViewSceneRegistry';
import { WaterNodeMaterial } from '@/features/graphic/materials/WaterMaterial';
import { RearViewUpdateSchedule } from './rearViewUpdateSchedule';

const FRAME_COLOR = new Color('#a9b6bf');
const HIT_COLOR = new Color('#ff5148');

export class RearViewPass {
  readonly camera = createRearViewCamera();
  readonly target = new RenderTarget(REAR_VIEW_TARGET_WIDTH, REAR_VIEW_TARGET_HEIGHT, { type: HalfFloatType });
  private readonly overlay = new Scene();
  private readonly overlayCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
  private readonly geometry = new PlaneGeometry(1, 1);
  // PlaneGeometry has V=1 at the top; TSL render-target sampling expects V=0.
  private readonly material = new MeshBasicNodeMaterial({ colorNode: texture(this.target.texture, uv().flipY()), transparent: true, depthTest: false, depthWrite: false });
  private readonly frameMaterial = new MeshBasicNodeMaterial({ color: FRAME_COLOR, transparent: true, toneMapped: false, depthTest: false, depthWrite: false });
  private readonly image = new Mesh(this.geometry, this.material);
  private readonly frame = new Group();
  private readonly frameEdges = Array.from({ length: 4 }, () => new Mesh(this.geometry, this.frameMaterial));
  private readonly size = new Vector2();
  private readonly viewport = new Vector4();
  private readonly scissor = new Vector4();
  private readonly registry = new RearViewSceneRegistry();
  private readonly updateSchedule = new RearViewUpdateSchedule(REAR_VIEW_INTERVAL_MS);
  private disposed = false;
  private outputTransform: string | null = null;

  constructor() {
    this.target.texture.name = 'RearViewTexture';
    this.overlayCamera.position.z = 1;
    this.frame.renderOrder = 0;
    this.image.renderOrder = 1;
    this.image.frustumCulled = false;
    this.frameEdges.forEach(edge => { edge.frustumCulled = false; });
    this.frame.add(...this.frameEdges);
    this.overlay.add(this.frame, this.image);
  }

  needsUpdate(now: number): boolean {
    return !this.disposed && this.updateSchedule.needsUpdate(now);
  }

  shouldUpdate(now: number, busy: boolean): boolean {
    return !this.disposed && this.updateSchedule.shouldUpdate(now, busy);
  }

  invalidate(): void {
    this.updateSchedule.invalidate();
  }

  /** The caller submits this after the main scene. Renderer and scene changes are scoped to this call. */
  render(renderer: WebGPURenderer, scene: Scene, now: number, presentation?: RearViewPresentation, prepareOnly = false, deferSceneUpdate = false): Promise<void> | undefined {
    if (this.disposed) return;
    if (presentation?.settings?.enabled === false) { this.invalidate(); return; }
    const target = renderer.getRenderTarget();
    const mrt = renderer.getMRT();
    const autoClear = renderer.autoClear;
    const toneMapping = renderer.toneMapping;
    const outputColorSpace = renderer.outputColorSpace;
    const overlayToneMapping = renderer.currentToneMapping ?? NoToneMapping;
    const overlayColorSpace = renderer.currentColorSpace ?? ColorManagement.workingColorSpace;
    const scissorTest = renderer.getScissorTest();
    renderer.getViewport(this.viewport);
    renderer.getScissor(this.scissor);
    try {
      renderer.setMRT(null);
      renderer.setScissorTest(false);
      if (this.needsUpdate(now) && !deferSceneUpdate) {
        const hidden: { object: Object3D; visible: boolean }[] = [];
        const shadows: { shadow: LightShadow; autoUpdate: boolean; needsUpdate: boolean }[] = [];
        const waterDepth = new Map<WaterNodeMaterial, number>();
        this.registry.refresh(scene);
        for (const object of this.registry.excluded) {
          if (!object.userData.excludeFromRearView) continue;
          hidden.push({ object, visible: object.visible });
          object.visible = false;
        }
        for (const shadow of this.registry.shadows) {
          shadows.push({ shadow, autoUpdate: shadow.autoUpdate, needsUpdate: shadow.needsUpdate });
          shadow.autoUpdate = false;
          shadow.needsUpdate = false;
        }
        for (const material of this.registry.waterMaterials()) {
          waterDepth.set(material, material.uniforms.uDepthEnabled.value);
          material.uniforms.uDepthEnabled.value = 0;
        }
        try {
          renderer.autoClear = true;
          renderer.toneMapping = NoToneMapping;
          renderer.outputColorSpace = ColorManagement.workingColorSpace;
          renderer.setRenderTarget(this.target);
          renderer.render(scene, this.camera);
          this.updateSchedule.didUpdate(now);
        } finally {
          hidden.forEach(({ object, visible }) => { object.visible = visible; });
          shadows.forEach(({ shadow, autoUpdate: update, needsUpdate }) => {
            shadow.autoUpdate = update;
            shadow.needsUpdate = needsUpdate;
          });
          waterDepth.forEach((value, material) => { material.uniforms.uDepthEnabled.value = value; });
        }
      }
      renderer.setRenderTarget(target);
      // Main post-processing already writes display colors to the canvas. Letting
      // Renderer convert this overlay would composite through its stale, full-screen
      // intermediate target and overwrite the main view. Convert only our fragments.
      const outputTransform = `${overlayToneMapping}:${overlayColorSpace}`;
      if (this.outputTransform !== outputTransform) {
        this.material.outputNode = renderOutput(output, overlayToneMapping, overlayColorSpace);
        this.frameMaterial.outputNode = renderOutput(output, NoToneMapping, overlayColorSpace);
        this.material.needsUpdate = this.frameMaterial.needsUpdate = true;
        this.outputTransform = outputTransform;
      }
      renderer.toneMapping = NoToneMapping;
      renderer.outputColorSpace = ColorManagement.workingColorSpace;
      renderer.autoClear = false;
      renderer.getSize(this.size);
      renderer.setViewport(0, 0, this.size.x, this.size.y);
      const display = getRearViewPresentation(presentation?.aimBlend ?? 0, presentation?.rearHitUntil ?? 0, now);
      const rect = getRearViewRect(this.size.x, this.size.y, display.scale, presentation?.settings, presentation?.insets);
      this.material.opacity = display.opacity;
      this.frameMaterial.color.lerpColors(FRAME_COLOR, HIT_COLOR, display.flash);
      this.frameMaterial.opacity = display.opacity + (1 - display.opacity) * display.flash;
      this.overlayCamera.left = -this.size.x / 2;
      this.overlayCamera.right = this.size.x / 2;
      this.overlayCamera.top = this.size.y / 2;
      this.overlayCamera.bottom = -this.size.y / 2;
      this.overlayCamera.updateProjectionMatrix();
      this.image.position.set(rect.left + rect.width / 2 - this.size.x / 2, this.size.y / 2 - rect.top - rect.height / 2, 0);
      this.image.scale.set(rect.width, rect.height, 1);
      this.frame.position.copy(this.image.position);
      this.frameEdges[0].position.set(0, rect.height / 2 + 0.5, 0);
      this.frameEdges[1].position.set(0, -rect.height / 2 - 0.5, 0);
      this.frameEdges[2].position.set(-rect.width / 2 - 0.5, 0, 0);
      this.frameEdges[3].position.set(rect.width / 2 + 0.5, 0, 0);
      this.frameEdges[0].scale.set(rect.width + 2, 1, 1);
      this.frameEdges[1].scale.set(rect.width + 2, 1, 1);
      this.frameEdges[2].scale.set(1, rect.height, 1);
      this.frameEdges[3].scale.set(1, rect.height, 1);
      // Prepare against the real output format without drawing over the lobby canvas.
      if (prepareOnly) {
        this.overlay.updateMatrixWorld(true);
        this.overlayCamera.updateMatrixWorld(true);
        return renderer.compileAsync(this.overlay, this.overlayCamera);
      }
      renderer.render(this.overlay, this.overlayCamera);
    } finally {
      renderer.autoClear = autoClear;
      renderer.toneMapping = toneMapping;
      renderer.outputColorSpace = outputColorSpace;
      renderer.setRenderTarget(target);
      renderer.setMRT(mrt);
      renderer.setViewport(this.viewport);
      renderer.setScissor(this.scissor);
      renderer.setScissorTest(scissorTest);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.registry.dispose();
    this.target.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.frameMaterial.dispose();
    this.overlay.clear();
  }
}

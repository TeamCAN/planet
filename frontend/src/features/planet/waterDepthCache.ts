import { InterleavedBufferAttribute, Matrix4, type BufferAttribute, type BufferGeometry, type Camera } from 'three';

function version(attribute: BufferAttribute | InterleavedBufferAttribute): number {
  return attribute instanceof InterleavedBufferAttribute ? attribute.data.version : attribute.version;
}

export class WaterDepthCache {
  private view = new Matrix4();
  private projection = new Matrix4();
  private root = new Matrix4();
  private camera: Camera | null = null;
  private geometryState: unknown[] = [];
  private valid = false;

  invalidate(): void { this.valid = false; }

  matches(camera: Camera, root: Matrix4, geometries: readonly BufferGeometry[]): boolean {
    if (!this.valid || this.camera !== camera || !this.view.equals(camera.matrixWorld)
      || !this.projection.equals(camera.projectionMatrix) || !this.root.equals(root)) return false;
    let index = 0;
    for (const geometry of geometries) {
      const position = geometry.getAttribute('position');
      const indices = geometry.index;
      if (this.geometryState[index++] !== geometry || this.geometryState[index++] !== position
        || this.geometryState[index++] !== version(position) || this.geometryState[index++] !== indices
        || this.geometryState[index++] !== indices?.version || this.geometryState[index++] !== geometry.drawRange.start
        || this.geometryState[index++] !== geometry.drawRange.count) return false;
    }
    return index === this.geometryState.length;
  }

  remember(camera: Camera, root: Matrix4, geometries: readonly BufferGeometry[]): void {
    this.camera = camera;
    this.view.copy(camera.matrixWorld);
    this.projection.copy(camera.projectionMatrix);
    this.root.copy(root);
    this.geometryState.length = 0;
    for (const geometry of geometries) {
      const position = geometry.getAttribute('position');
      this.geometryState.push(geometry, position, version(position), geometry.index, geometry.index?.version, geometry.drawRange.start, geometry.drawRange.count);
    }
    this.valid = true;
  }
}

import { Frustum, Matrix4, Sphere, type BufferGeometry, type Camera } from 'three';

export class WaterPassVisibility {
  private frustum = new Frustum();
  private viewProjection = new Matrix4();
  private sphere = new Sphere();

  contributes(camera: Camera, root: Matrix4, geometries: readonly BufferGeometry[], count = geometries.length): boolean {
    camera.updateWorldMatrix(true, false);
    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.viewProjection, camera.coordinateSystem, camera.reversedDepth);
    for (let i = 0; i < count; i++) {
      const geometry = geometries[i];
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      if (!geometry.boundingSphere) return true;
      this.sphere.copy(geometry.boundingSphere);
      // 해안 거품·수면 변형과 수치 오차를 포함하는 보수적 여유
      this.sphere.radius += 8;
      this.sphere.applyMatrix4(root);
      if (this.frustum.intersectsSphere(this.sphere)) return true;
    }
    return false;
  }
}

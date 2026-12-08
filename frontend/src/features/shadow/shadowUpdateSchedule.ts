import { Matrix4, Quaternion, Vector3, type Camera } from 'three';

/** Retain the captured view until its maps update; force refresh for discontinuities. */
export class ShadowUpdateSchedule {
  private camera: Camera | null = null;
  private projection = new Matrix4();
  private position = new Vector3();
  private rotation = new Quaternion();
  private currentPosition = new Vector3();
  private currentRotation = new Quaternion();
  private scale = new Vector3();

  requested(camera: Camera, active: boolean, automatic: boolean | undefined, requested: boolean): boolean {
    if (!active) { this.camera = null; return false; }
    camera.updateWorldMatrix(true, false);
    camera.matrixWorld.decompose(this.currentPosition, this.currentRotation, this.scale);
    const changed = this.camera !== camera || !this.projection.equals(camera.projectionMatrix)
      || this.position.distanceToSquared(this.currentPosition) > 4
      || Math.abs(this.rotation.dot(this.currentRotation)) < Math.cos(5 * Math.PI / 360);
    if (automatic !== false || requested || changed) {
      this.camera = camera;
      this.projection.copy(camera.projectionMatrix);
      this.position.copy(this.currentPosition);
      this.rotation.copy(this.currentRotation);
      return true;
    }
    return false;
  }
}

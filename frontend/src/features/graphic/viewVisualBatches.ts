import { Frustum, Matrix4, Sphere, Vector3, type Camera, type Vector3Like } from 'three';
import { avatarBehindPlanet } from '@/features/player/remoteAvatarCulling';

/** Conservative point/small-object visibility. No gameplay state is removed by this filter. */
export class ViewVisualFilter {
  private frustum = new Frustum();
  private projection = new Matrix4();
  private cameraPosition = new Vector3();
  private sphere = new Sphere();
  begin(camera: Camera) {
    camera.updateWorldMatrix(true, false);
    this.cameraPosition.setFromMatrixPosition(camera.matrixWorld);
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projection, camera.coordinateSystem, camera.reversedDepth);
  }
  visible(position: Vector3Like, radius: number, maxDistance = Infinity) {
    this.sphere.center.copy(position); this.sphere.radius = radius;
    return this.cameraPosition.distanceToSquared(position) <= (maxDistance + radius) ** 2
      && !avatarBehindPlanet(this.cameraPosition, this.sphere.center, radius)
      && this.frustum.intersectsSphere(this.sphere);
  }
}

interface ViewBatch { renderView: (camera: Camera) => void; restoreMain: () => void }
const batches = new Set<ViewBatch>();
export function registerViewVisualBatch(batch: ViewBatch) { batches.add(batch); return () => { batches.delete(batch); }; }
export function withViewVisualBatches<T>(camera: Camera, render: () => T): T {
  const updated: ViewBatch[] = [];
  try {
    for (const batch of batches) { updated.push(batch); batch.renderView(camera); }
    return render();
  } finally { for (const batch of updated) batch.restoreMain(); }
}

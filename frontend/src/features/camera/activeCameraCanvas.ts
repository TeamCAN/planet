let activeCanvas: HTMLCanvasElement | null = null;
let revision = 0;

export function registerCameraCanvas(canvas: HTMLCanvasElement) {
  activeCanvas = canvas;
  const registration = ++revision;
  return () => {
    if (registration === revision) {
      activeCanvas = null;
      revision++;
    }
  };
}

export function getCameraCanvasRevision() {
  return revision;
}

export function getActiveCameraCanvas() {
  return activeCanvas?.isConnected ? activeCanvas : null;
}

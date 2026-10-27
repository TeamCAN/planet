let activeCanvas: HTMLCanvasElement | null = null;
let revision = 0;
const listeners = new Set<() => void>();

export function subscribeCameraCanvas(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function registerCameraCanvas(canvas: HTMLCanvasElement) {
  activeCanvas = canvas;
  const registration = ++revision;
  listeners.forEach(listener => listener());
  return () => {
    if (registration === revision) {
      activeCanvas = null;
      revision++;
      listeners.forEach(listener => listener());
    }
  };
}

export function getCameraCanvasRevision() {
  return revision;
}

export function getActiveCameraCanvas() {
  return activeCanvas?.isConnected ? activeCanvas : null;
}

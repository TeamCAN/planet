let activeCanvas: HTMLCanvasElement | null = null;

export function registerCameraCanvas(canvas: HTMLCanvasElement) {
  activeCanvas = canvas;
  return () => {
    if (activeCanvas === canvas) activeCanvas = null;
  };
}

export function getActiveCameraCanvas() {
  return activeCanvas?.isConnected ? activeCanvas : null;
}

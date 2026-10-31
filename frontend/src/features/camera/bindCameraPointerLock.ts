import { canRequestCameraPointerLock } from './cameraPointerLockPolicy';
import { requestCameraPointerLock } from './requestCameraPointerLock';

export function bindCameraPointerLock(canvas: HTMLCanvasElement) {
  const onPointerDown = (event: PointerEvent) => {
    // Acquire on press, before a held mouse button can drag outside a window.
    if (event.pointerType !== 'mouse' || (event.button !== 0 && event.button !== 2)) return;
    void requestCameraPointerLock(canvas);
  };
  const onContextMenu = (event: MouseEvent) => {
    if (canRequestCameraPointerLock(canvas, 'canvas')) event.preventDefault();
  };
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('contextmenu', onContextMenu);
  return () => {
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('contextmenu', onContextMenu);
  };
}

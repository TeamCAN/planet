import { Vector2 } from "three";
import { screenPointToNdc } from "./screenAim";

let crosshairElement: HTMLElement | null = null;
const ndc = new Vector2();
export function registerCrosshairElement(element: HTMLDivElement | null) {
  crosshairElement = element;
}

export function getCrosshairNdc(canvas: HTMLCanvasElement) {
  const canvasRect = canvas.getBoundingClientRect();
  const rect = crosshairElement?.getBoundingClientRect();
  // Before the ADS HUD mounts, use its CSS fixed 50%/50% viewport position.
  const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const y = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
  return screenPointToNdc(x, y, canvasRect, ndc);
}

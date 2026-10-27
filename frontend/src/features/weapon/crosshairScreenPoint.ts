import { Vector2 } from 'three';
import { screenPointToNdc, type ScreenRect } from './screenAim';

let crosshairElement: HTMLElement | null = null;
let cachedCanvas: HTMLCanvasElement | null = null;
let canvasRect: ScreenRect | null = null;
let crosshairRect: ScreenRect | null = null;
let dirty = true;
let resizeObserver: ResizeObserver | null = null;
let crosshairMutations: MutationObserver | null = null;
const ndc = new Vector2();

export function invalidateCrosshairLayout() { dirty = true; }

export function registerCrosshairElement(element: HTMLDivElement | null) {
  if (crosshairElement) resizeObserver?.unobserve(crosshairElement);
  crosshairElement = element;
  if (element) resizeObserver?.observe(element);
  crosshairMutations?.disconnect();
  if (element) crosshairMutations?.observe(element, { attributes: true, attributeFilter: ['style', 'class'] });
  dirty = true;
}

export function observeCrosshairLayout(canvas: HTMLCanvasElement): () => void {
  cachedCanvas = canvas;
  dirty = true;
  resizeObserver = new ResizeObserver(invalidateCrosshairLayout);
  resizeObserver.observe(canvas);
  if (crosshairElement) resizeObserver.observe(crosshairElement);
  const mutations = new MutationObserver(invalidateCrosshairLayout);
  crosshairMutations = new MutationObserver(invalidateCrosshairLayout);
  for (let ancestor: HTMLElement | null = canvas; ancestor; ancestor = ancestor.parentElement) {
    mutations.observe(ancestor, { attributes: true, attributeFilter: ['style', 'class'], childList: true });
  }
  if (crosshairElement) crosshairMutations.observe(crosshairElement, { attributes: true, attributeFilter: ['style', 'class'] });
  window.addEventListener('resize', invalidateCrosshairLayout);
  window.addEventListener('scroll', invalidateCrosshairLayout, true);
  window.visualViewport?.addEventListener('resize', invalidateCrosshairLayout);
  window.visualViewport?.addEventListener('scroll', invalidateCrosshairLayout);
  return () => {
    resizeObserver?.disconnect();
    resizeObserver = null;
    mutations.disconnect();
    crosshairMutations?.disconnect();
    crosshairMutations = null;
    window.removeEventListener('resize', invalidateCrosshairLayout);
    window.removeEventListener('scroll', invalidateCrosshairLayout, true);
    window.visualViewport?.removeEventListener('resize', invalidateCrosshairLayout);
    window.visualViewport?.removeEventListener('scroll', invalidateCrosshairLayout);
    cachedCanvas = null;
    canvasRect = null;
    crosshairRect = null;
    dirty = true;
  };
}

export function getCrosshairNdc(canvas: HTMLCanvasElement, refresh = false) {
  if (dirty || refresh || cachedCanvas !== canvas || !canvasRect) {
    cachedCanvas = canvas;
    canvasRect = canvas.getBoundingClientRect();
    crosshairRect = crosshairElement?.getBoundingClientRect() ?? null;
    dirty = false;
  }
  const x = crosshairRect ? crosshairRect.left + crosshairRect.width / 2 : window.innerWidth / 2;
  const y = crosshairRect ? crosshairRect.top + crosshairRect.height / 2 : window.innerHeight / 2;
  return screenPointToNdc(x, y, canvasRect, ndc);
}

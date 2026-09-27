import type { RenderTarget } from 'three';

interface PreparationRenderer {
  getRenderTarget(): RenderTarget | null;
  setRenderTarget(target: RenderTarget | null): void;
}

export function withPreparationOutput<T>(renderer: PreparationRenderer, target: RenderTarget, render: () => T): T {
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  try { return render(); }
  finally { renderer.setRenderTarget(previous); }
}

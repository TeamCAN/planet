import { createContext, useContext } from 'react';
import type { EffectiveGraphics } from './types';

export interface GraphicsRuntime {
  effective: EffectiveGraphics;
  run: (operation: () => void, label?: string) => boolean;
  rendered: () => void;
}

export const GraphicsRuntimeContext = createContext<GraphicsRuntime | null>(null);

export function useGraphicsRuntime(): GraphicsRuntime {
  const runtime = useContext(GraphicsRuntimeContext);
  if (!runtime) throw new Error('GraphicsRuntimeBridge 필요');
  return runtime;
}

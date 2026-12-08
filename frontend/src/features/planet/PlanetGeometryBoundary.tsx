import { useLayoutEffect, type ReactNode } from 'react';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { readPlanetGeometry } from './planetGeometryResource';

export default function PlanetGeometryBoundary({ children }: { children: ReactNode }) {
  readPlanetGeometry();
  useLayoutEffect(() => {
    const loading = useLoadingStore.getState();
    loading.setGeometryStage('loading-cache');
    loading.setGeometryProgress(100);
  }, []);
  return children;
}

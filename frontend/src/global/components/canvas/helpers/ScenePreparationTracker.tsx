import { useEffect } from 'react';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';

export default function ScenePreparationTracker() {
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const loading = useLoadingStore.getState();
      if (!loading.hasSceneWork) loading.completeScenePreparation();
    });

    return () => cancelAnimationFrame(frame);
  }, []);

  return null;
}

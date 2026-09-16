import { useEffect } from 'react';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { scheduleLoadingTask } from '@/global/utils/loadingScheduler';

export default function ScenePreparationTracker() {
  useEffect(() => {
    return scheduleLoadingTask(() => {
      const loading = useLoadingStore.getState();
      if (!loading.hasSceneWork) loading.completeScenePreparation();
    });
  }, []);

  return null;
}

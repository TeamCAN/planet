import type { ReactNode } from 'react';
import { useUiStore } from '@/ui/stores/useUiStore';

interface UiManagerProps {
  children: ReactNode;
}

export function UiManager({ children }: UiManagerProps) {
  return <>{children}</>;
}

export function useUiManager() {
  const showPanel = useUiStore((state) => state.showPanel);
  const hidePanel = useUiStore((state) => state.hidePanel);
  const togglePanel = useUiStore((state) => state.togglePanel);
  const panels = useUiStore((state) => state.panels);

  return { showPanel, hidePanel, togglePanel, panels };
}

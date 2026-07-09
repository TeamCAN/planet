import { useUiStore } from '@/features/ui/stores/useUiStore';

// Convenience hook that exposes the panel visibility actions/state from useUiStore for consuming components.
export function useUiManager() {
  const showPanel = useUiStore((state) => state.showPanel);
  const hidePanel = useUiStore((state) => state.hidePanel);
  const togglePanel = useUiStore((state) => state.togglePanel);
  const panels = useUiStore((state) => state.panels);

  return { showPanel, hidePanel, togglePanel, panels };
}

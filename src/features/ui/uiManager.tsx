import type { ReactNode } from 'react';

interface UiManagerProps {
  children: ReactNode;
}

export function UiManager({ children }: UiManagerProps) {
  return <>{children}</>;
}

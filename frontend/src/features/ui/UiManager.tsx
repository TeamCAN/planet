import type { ReactNode } from 'react';

interface UiManagerProps {
  children: ReactNode;
}

// 현재는 기능 없음 ㅜ.
// 향후 UI 전역 컨텍스트(테마, 로케일, 알림 등)를 주입할 확장 포인트로 유지할 예정임.
// 불필요하다 판단되면 제거해도 될듯.
export function UiManager({ children }: UiManagerProps) {
  return <>{children}</>;
}

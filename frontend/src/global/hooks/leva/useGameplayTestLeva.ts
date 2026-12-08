import { useEffect, useRef } from 'react';
import { button, useControls } from 'leva';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useProgressionStore } from '@/features/progression/useProgressionStore';
import type { ProgressionDebugGrant } from '@/features/progression/types';


export function useGameplayTestLeva() {
  const send = useRef<(request: ProgressionDebugGrant) => void>(() => undefined);
  const [, set] = useControls('Gameplay Test', () => ({
    level: { value: 1, label: '현재 레벨', editable: false },
    pendingChoices: { value: 0, label: '남은 증강 선택', editable: false },
    status: { value: '서버 연결 필요', label: '상태', editable: false },
    '+1 level': button(() => send.current({ levels: 1 })),
    '+10 levels': button(() => send.current({ levels: 10 })),
    invulnerable: {
      label: '무적', value: false,
      onChange: (value: boolean, _path: string, context: { fromPanel: boolean; initial: boolean }) => {
        if (context.fromPanel && !context.initial) send.current({ invulnerable: value });
      },
    },
    moveSpeedMultiplier: {
      label: '이동속도 배율', value: 1, min: 1, max: 10, step: .25,
      // Send once when editing ends, so dragging cannot exhaust the server request budget.
      onEditEnd: (value: number) => send.current({ moveSpeedMultiplier: value }),
    },
    '테스트 설정 초기화': button(() => send.current({ invulnerable: false, moveSpeedMultiplier: 1 })),
  }), { collapsed: true, render: get => get('Runtime.scene') === 'EMBER_PLANET' });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending: { request: ProgressionDebugGrant; level: number; received: number } | null = null;
    const statusText: Record<string, string> = {
      FORBIDDEN: '개발 기능 권한이 없습니다', NOT_ALIVE: '생존 중인 TPS 플레이어만 사용할 수 있습니다',
      RATE_LIMITED: '요청이 너무 빠릅니다. 잠시 후 다시 시도하세요', INVALID_CHOICE: '서버가 설정값을 거부했습니다',
    };
    const sync = (failure?: string) => {
      const { snapshot, result, receivedCount } = useProgressionStore.getState();
      const connected = useNetworkStore.getState().connectionState === 'connected';
      const unsupported = snapshot.revision >= 0 && !snapshot.debug;
      if (!connected || unsupported || result !== 'OK' || failure) {
        pending = null; clearTimeout(timer);
      } else if (pending && receivedCount > pending.received) {
        const request = pending.request;
        if ((request.invulnerable === undefined || snapshot.debug?.invulnerable === request.invulnerable)
          && (request.moveSpeedMultiplier === undefined || snapshot.debug?.moveSpeedMultiplier === request.moveSpeedMultiplier)
          && (!request.levels || snapshot.level >= Math.min(100, pending.level + request.levels))) {
          pending = null; clearTimeout(timer);
        }
      }
      set({ level: snapshot.level, pendingChoices: snapshot.pendingChoices,
        ...(!pending ? { invulnerable: snapshot.debug?.invulnerable ?? false,
          moveSpeedMultiplier: snapshot.debug?.moveSpeedMultiplier ?? 1 } : {}),
        status: !connected ? '서버 연결 필요' : unsupported ? '서버 업데이트 필요: 백엔드를 재시작하세요'
          : failure ?? (result !== 'OK' ? statusText[result] ?? result
            : pending ? '서버 응답 대기 중' : snapshot.revision < 0 ? '서버 상태 수신 중' : '적용됨') });
    };
    send.current = request => {
      const network = useNetworkStore.getState();
      if (network.connectionState !== 'connected' || !network.grantProgression) { sync('서버 연결 필요'); return; }
      const state = useProgressionStore.getState();
      pending = { request, level: state.snapshot.level, received: state.receivedCount };
      clearTimeout(timer);
      const sent: unknown = network.grantProgression(request);
      if (sent === false) { sync('전송 실패: 세션 연결을 확인하세요'); return; }
      sync();
      if (pending) timer = setTimeout(() => sync('서버 응답 없음: 연결과 백엔드 버전을 확인하세요'), 3000);
    };
    sync();
    const stopProgression = useProgressionStore.subscribe((state, previous) => {
      if (state.snapshot !== previous.snapshot || state.result !== previous.result || state.receivedCount !== previous.receivedCount) sync();
    });
    const stopNetwork = useNetworkStore.subscribe((state, previous) => {
      if (state.connectionState !== previous.connectionState) sync();
    });
    return () => { clearTimeout(timer); send.current = () => undefined; stopProgression(); stopNetwork(); };
  }, [set]);
}

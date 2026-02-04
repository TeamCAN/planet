import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePeerNetwork } from './usePeerNetwork';
import { NetworkUI } from './NetworkUI';
import { useNetworkStore } from './useNetworkStore';

/**
 * 네트워크 초기화 및 UI 관리 컴포넌트
 * - PeerJS 네트워크 초기화
 * - NetworkUI를 createPortal로 DOM에 렌더링 (최적화됨)
 */
export function NetworkManager() {
    const networkState = usePeerNetwork();
    const setSendTransform = useNetworkStore(state => state.setSendTransform);
    const [container, setContainer] = useState<HTMLElement | null>(null);

    // sendTransform 함수를 전역 스토어에 저장
    useEffect(() => {
        setSendTransform(networkState.sendTransform);
    }, [networkState.sendTransform, setSendTransform]);

    // DOM 컨테이너 한 번만 생성
    useEffect(() => {
        const uiContainer = document.createElement('div');
        uiContainer.id = 'network-ui-container';
        document.body.appendChild(uiContainer);
        setContainer(uiContainer);

        return () => {
            document.body.removeChild(uiContainer);
        };
    }, []);

    // createPortal로 렌더링 (의존성 변경 시 re-render만 발생, root 재생성 없음)
    return container ? createPortal(<NetworkUI {...networkState} />, container) : null;
}

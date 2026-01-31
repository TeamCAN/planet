import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { usePeerNetwork } from './usePeerNetwork';
import { NetworkUI } from './NetworkUI';
import { useNetworkStore } from './useNetworkStore';

/**
 * 네트워크 초기화 및 UI 관리 컴포넌트
 * - PeerJS 네트워크 초기화
 * - NetworkUI를 DOM에 마운트
 */
export function NetworkManager() {
    const networkState = usePeerNetwork();
    const setSendTransform = useNetworkStore(state => state.setSendTransform);

    // sendTransform 함수를 전역 스토어에 저장
    useEffect(() => {
        setSendTransform(networkState.sendTransform);
    }, [networkState.sendTransform, setSendTransform]);

    // NetworkUI를 DOM에 마운트
    useEffect(() => {
        const uiContainer = document.createElement('div');
        uiContainer.id = 'network-ui-container';
        document.body.appendChild(uiContainer);

        const root = createRoot(uiContainer);
        root.render(<NetworkUI {...networkState} />);

        return () => {
            root.unmount();
            document.body.removeChild(uiContainer);
        };
    }, [networkState.peerId, networkState.connectionState, networkState.connectedPeers]);

    return null;
}

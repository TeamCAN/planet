import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useServerNetwork } from './hooks/useServerNetwork';
import { NetworkUI } from './NetworkUI';
import { SessionSelectScreen } from './SessionSelectScreen';

interface NetworkManagerProps {
    sceneName?: string;
}

export function NetworkManager({ sceneName = 'GAME' }: NetworkManagerProps) {
    const networkState = useServerNetwork();
    const { autoJoinRoom, disconnectAll, playerId, role, roomId, connectionState } = networkState;
    const [container] = useState(() => {
        const uiContainer = document.createElement('div');
        uiContainer.id = 'network-ui-container';
        return uiContainer;
    });
    const [showSessionSelect, setShowSessionSelect] = useState(false);
    const prevSceneNameRef = useRef(sceneName);

    useEffect(() => {
        document.body.appendChild(container);

        return () => {
            document.body.removeChild(container);
        };
    }, [container]);

    useEffect(() => {
        if (prevSceneNameRef.current === sceneName) return;
        if (prevSceneNameRef.current === 'SESSION_SELECT' || sceneName === 'SESSION_SELECT') {
            prevSceneNameRef.current = sceneName;
            return;
        }

        void disconnectAll();
        prevSceneNameRef.current = sceneName;
    }, [disconnectAll, sceneName]);

    useEffect(() => {
        if (!playerId || roomId || role !== 'solo') return;
        if (connectionState !== 'connected') return;
        if (sceneName === 'ENTRY' || sceneName === 'PLANET_SELECT' || sceneName === 'SESSION_SELECT') return;

        void autoJoinRoom().catch((error) => {
            console.error('[Room] 자동 세션 배정 실패:', error);
        });
    }, [autoJoinRoom, playerId, role, roomId, sceneName, connectionState]);

    return createPortal(
        <>
            {sceneName === 'SESSION_SELECT' ? (
                <SessionSelectScreen {...networkState} />
            ) : (
                <NetworkUI
                    {...networkState}
                    onOpenSessionSelect={() => setShowSessionSelect(true)}
                />
            )}
            {sceneName !== 'SESSION_SELECT' && showSessionSelect && (
                <SessionSelectScreen
                    {...networkState}
                    onClose={() => setShowSessionSelect(false)}
                />
            )}
        </>,
        container,
    );
}

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useServerNetwork } from './hooks/useServerNetwork';
import { NetworkUI } from './NetworkUI';
import { SessionSelectScreen } from './SessionSelectScreen';
import { usePlanetUiModeStore } from '@/features/ui/stores/usePlanetUiModeStore';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';

interface NetworkManagerProps {
    sceneName?: string;
}

export function NetworkManager({ sceneName = 'GAME' }: NetworkManagerProps) {
    const networkState = useServerNetwork();
    const planetUiMode = usePlanetUiModeStore((state) => state.mode);
    const { autoJoinRoom, disconnectAll, playerId, roomId, connectionState } = networkState;
    const [container] = useState(() => {
        const uiContainer = document.createElement('div');
        uiContainer.id = 'network-ui-container';
        return uiContainer;
    });
    const [showSessionSelect, setShowSessionSelect] = useState(false);
    const prevSceneNameRef = useRef(sceneName);
    // Phones have no room for the debug panel over the touch controls; it needs the explicit development mode there.
    const showDevelopmentUi = planetUiMode === 'development'
        || (!isMobileBrowser() && sceneName !== 'PLANET' && sceneName !== 'PLANET_SELECT');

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

        if ((prevSceneNameRef.current === 'PLANET_SELECT' && (sceneName === 'PLANET' || sceneName === 'EMBER_PLANET'))
            || ((prevSceneNameRef.current === 'PLANET' || prevSceneNameRef.current === 'EMBER_PLANET') && sceneName === 'PLANET_SELECT')) {
            prevSceneNameRef.current = sceneName;
            return;
        }

        void disconnectAll();
        prevSceneNameRef.current = sceneName;
    }, [disconnectAll, sceneName]);

    useEffect(() => {
        if (!playerId || roomId) return;
        if (connectionState !== 'connected') return;
        if (sceneName === 'ENTRY' || sceneName === 'SESSION_SELECT') return;
        // 세션 선택 모달이 열려 있는 동안(예: 나가기 → 새 세션 생성/참가 흐름)은 사용자가
        // 직접 세션을 고르는 중이므로 백그라운드 자동매칭이 끼어들면 안 된다. 이걸 막지 않으면
        // leaveRoom() 직후 roomId가 비는 순간 이 effect가 먼저 자동 방에 재참가시켜버려서,
        // 뒤이은 createRoom/joinRoom REST 호출이 "이미 다른 세션에 참가 중"으로 실패한다.
        if (showSessionSelect) return;

        void autoJoinRoom().catch((error) => {
            console.error('[Room] 자동 세션 배정 실패:', error);
        });
    }, [autoJoinRoom, playerId, roomId, sceneName, connectionState, showSessionSelect]);

    return createPortal(
        <>
            {sceneName === 'SESSION_SELECT' ? (
                <SessionSelectScreen {...networkState} />
            ) : showDevelopmentUi ? (
                <NetworkUI
                    {...networkState}
                    onOpenSessionSelect={() => setShowSessionSelect(true)}
                />
            ) : null}
            {sceneName !== 'SESSION_SELECT' && showDevelopmentUi && showSessionSelect && (
                <SessionSelectScreen
                    {...networkState}
                    onClose={() => setShowSessionSelect(false)}
                />
            )}
        </>,
        container,
    );
}

// planet/src/global/lifecycles/NetworkTick.tsx
import { useWorld } from "koota/react";
import { useFrame } from "@react-three/fiber";
import { useNetworkStore } from "@/features/network/useNetworkStore";
import { syncNetworkTransform } from "@/core/systems/syncNetworkTransform";

/**
 * 네트워크 동기화를 담당하는 Lifecycle 컴포넌트
 * - 매 프레임마다 로컬 플레이어의 Transform을 네트워크로 전송
 */
export default function NetworkTick() {
    const world = useWorld();
    const sendTransform = useNetworkStore(state => state.sendTransform);

    useFrame(() => {
        // sendTransform이 초기화된 경우에만 실행
        if (sendTransform) {
            syncNetworkTransform(world, sendTransform);
        }
    });

    return null;
}

import { create } from 'zustand';

// 원격 플레이어의 위치와 회전 정보를 저장하는 Transform 인터페이스
export interface PlayerTransform {
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number }; // Quaternion
}

// 플레이어 스토어 인터페이스 정의
// 여러 원격 플레이어들의 상태를 중앙에서 관리
interface PlayerStore {
    // 원격 플레이어들의 Transform 정보를 ID로 매핑한 객체
    remotePlayers: Record<string, PlayerTransform>;

    // 원격 플레이어의 위치/회전 정보를 업데이트하는 함수
    updateRemotePlayer: (id: string, transform: PlayerTransform) => void;

    // 연결이 끊긴 원격 플레이어를 제거하는 함수
    removeRemotePlayer: (id: string) => void;
}

// Zustand 스토어 생성
// 플레이어 상태를 전역에서 관리하고 리액트 컴포넌트에서 접근 가능
export const usePlayerStore = create<PlayerStore>((set) => ({
    // 초기 상태: 빈 플레이어 목록
    remotePlayers: {},

    // 플레이어 업데이트: 기존 플레이어 목록에 새로운/업데이트된 Transform 병합
    updateRemotePlayer: (id, transform) =>
        set((state) => ({
            remotePlayers: { ...state.remotePlayers, [id]: transform }
        })),

    // 플레이어 제거: 해당 ID를 제외한 나머지 플레이어들로 새 객체 생성
    removeRemotePlayer: (id) =>
        set((state) => {
            // 기존 플레이어 목록을 복사
            const { [id]: removed, ...rest } = state.remotePlayers;
            // 해당 ID를 제외한 나머지만 반환
            return { remotePlayers: rest };
        }),
}));

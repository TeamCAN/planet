// 네트워크로 전송되는 Transform 데이터 구조
// 플레이어의 위치(position)와 회전(rotation) 정보를 담음
export interface NetworkTransform {
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number }; // Quaternion 형식
}

// 네트워크 메시지 타입 정의
// 추후 다양한 메시지 타입 추가 가능 ('chat', 'action' 등)
export interface NetworkMessage {
    type: 'transform' | 'playerJoin' | 'playerLeave';
    data: NetworkTransform;
    senderId?: string; // 메시지를 보낸 플레이어 ID
}

// 네트워크 업데이트 빈도 제어를 위한 상수
// 20Hz = 초당 20번 업데이트 (50ms마다 1번)
export const NETWORK_UPDATE_RATE = 20; // Hz
export const NETWORK_UPDATE_INTERVAL = 1000 / NETWORK_UPDATE_RATE; // ms
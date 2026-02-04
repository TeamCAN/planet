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

// sendTransform 함수 시그니처 타입
export type SendTransformFn = (
    position: { x: number; y: number; z: number },
    quaternion: { x: number; y: number; z: number; w: number }
) => void;

// 네트워크 스토어 인터페이스
export interface NetworkStore {
    sendTransform: SendTransformFn | null;
    setSendTransform: (fn: SendTransformFn) => void;
}

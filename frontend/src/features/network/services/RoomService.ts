import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '@/db/firebase/config';

export interface RoomDocument {
    sessionId: string;
    sessionName: string;
    hostPeerId: string;
    members: string[];
    maxPlayers: number;
    autoMatch: boolean;
    inviteOnly: boolean;
    createdAt: number;
    updatedAt: number;
}

interface JoinSessionResponse {
    session: RoomDocument;
    hostPeerId: string;
}

interface PromoteHostResponse {
    promoted: boolean;
    session: RoomDocument | null;
}

interface RoomOptions {
    autoMatch?: boolean;
    inviteOnly?: boolean;
    invitePassword?: string;
}

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080';

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const response = await fetch(`${apiBaseUrl}${path}`, {
        credentials: 'include',
        ...init,
        headers: {
            'Content-Type': 'application/json',
            ...init?.headers,
        },
    });

    if (response.status === 204) {
        return undefined as T;
    }

    const body = (await response.json().catch(() => null)) as (T & { message?: string }) | null;
    if (!response.ok) {
        throw new Error(body?.message ?? '세션 요청에 실패했습니다.');
    }
    return body as T;
};

// 방 생성/참가/퇴장 및 호스트 승격을 위한 서비스 인터페이스
export interface IRoomService {
    listRooms(): Promise<RoomDocument[]>;
    getRoom(roomId: string): Promise<RoomDocument>;
    createRoom(roomName: string, myPeerId: string, options?: RoomOptions): Promise<string>;
    joinRoom(roomId: string, myPeerId: string, invitePassword?: string): Promise<string>;
    leaveRoom(roomId: string, myPeerId: string, keepalive?: boolean): Promise<void>;
    heartbeatRoom(roomId: string, myPeerId: string): Promise<void>;
    listenToRoomChanges(roomId: string, onHostChange: (newHostPeerId: string) => void): () => void;
    promoteToHost(roomId: string, myPeerId: string): Promise<void>;
    checkAndPromote(roomId: string, oldHostPeerId: string, myPeerId: string): Promise<boolean>;
}

export class BackendRoomService implements IRoomService {
    async listRooms(): Promise<RoomDocument[]> {
        return request<RoomDocument[]>('/api/sessions');
    }

    async getRoom(roomId: string): Promise<RoomDocument> {
        return request<RoomDocument>(`/api/sessions/${roomId}`);
    }

    async createRoom(roomName: string, myPeerId: string, options: RoomOptions = {}): Promise<string> {
        const session = await request<RoomDocument>('/api/sessions', {
            method: 'POST',
            body: JSON.stringify({
                sessionName: roomName || '새 세션',
                hostPeerId: myPeerId,
                maxPlayers: 8,
                autoMatch: Boolean(options.autoMatch),
                inviteOnly: Boolean(options.inviteOnly),
                invitePassword: options.invitePassword,
            }),
        });
        return session.sessionId;
    }

    async joinRoom(roomId: string, myPeerId: string, invitePassword?: string): Promise<string> {
        const response = await request<JoinSessionResponse>(`/api/sessions/${roomId}/join`, {
            method: 'POST',
            body: JSON.stringify({ peerId: myPeerId, invitePassword }),
        });
        return response.hostPeerId;
    }

    async leaveRoom(roomId: string, myPeerId: string, keepalive = false): Promise<void> {
        await request<void>(`/api/sessions/${roomId}/leave`, {
            method: 'POST',
            keepalive,
            body: JSON.stringify({ peerId: myPeerId }),
        });
    }

    async heartbeatRoom(roomId: string, myPeerId: string): Promise<void> {
        await request<void>(`/api/sessions/${roomId}/heartbeat`, {
            method: 'POST',
            body: JSON.stringify({ peerId: myPeerId }),
        });
    }

    // 방 문서를 구독하여 hostPeerId 변경 시 콜백을 호출한다 (구독 해제 함수를 반환)
    listenToRoomChanges(roomId: string, onHostChange: (newHostPeerId: string) => void): () => void {
        const roomRef = doc(db, 'gameSessions', roomId);
        let initialized = false;
        let lastHostPeerId = '';

        return onSnapshot(roomRef, (snapshot) => {
            if (!snapshot.exists()) return;

            const data = snapshot.data() as RoomDocument;
            if (!initialized) {
                initialized = true;
                lastHostPeerId = data.hostPeerId;
                return;
            }

            if (data.hostPeerId !== lastHostPeerId) {
                lastHostPeerId = data.hostPeerId;
                onHostChange(data.hostPeerId);
            }
        });
    }

    // 방 문서의 hostPeerId를 강제로 갱신한다
    async promoteToHost(roomId: string, myPeerId: string): Promise<void> {
        const snapshot = await getDoc(doc(db, 'gameSessions', roomId));
        if (!snapshot.exists()) {
            throw new Error('세션을 찾을 수 없습니다.');
        }

        const room = snapshot.data() as RoomDocument;
        await request<PromoteHostResponse>(`/api/sessions/${roomId}/promote`, {
            method: 'POST',
            body: JSON.stringify({
                oldHostPeerId: room.hostPeerId,
                peerId: myPeerId,
            }),
        });
    }

    async checkAndPromote(roomId: string, oldHostPeerId: string, myPeerId: string): Promise<boolean> {
        const response = await request<PromoteHostResponse>(`/api/sessions/${roomId}/promote`, {
            method: 'POST',
            body: JSON.stringify({
                oldHostPeerId,
                peerId: myPeerId,
            }),
        });
        return response.promoted;
    }
}

export const roomService = new BackendRoomService();

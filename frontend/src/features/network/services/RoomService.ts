import { getIdToken } from '@/features/accounts/auth/services/authService';

export interface RoomDocument {
    sessionId: string;
    sessionName: string;
    members: string[];
    maxPlayers: number;
    autoMatch: boolean;
    inviteOnly: boolean;
    createdAt: number;
    updatedAt: number;
}

export interface RoomOptions {
    autoMatch?: boolean;
    inviteOnly?: boolean;
    invitePassword?: string;
}

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080';

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const token = await getIdToken();
    const response = await fetch(`${apiBaseUrl}${path}`, {
        credentials: 'include',
        ...init,
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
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
    createRoom(roomName: string, options?: RoomOptions): Promise<string>;
    joinRoom(roomId: string, invitePassword?: string): Promise<void>;
    leaveRoom(roomId: string): Promise<void>;
    heartbeatRoom(roomId: string): Promise<void>;
}

export class BackendRoomService implements IRoomService {
    async listRooms(): Promise<RoomDocument[]> {
        return request<RoomDocument[]>('/api/sessions');
    }

    async getRoom(roomId: string): Promise<RoomDocument> {
        return request<RoomDocument>(`/api/sessions/${roomId}`);
    }

    async createRoom(roomName: string, options: RoomOptions = {}): Promise<string> {
        const session = await request<RoomDocument>('/api/sessions', {
            method: 'POST',
            body: JSON.stringify({
                sessionName: roomName || '새 세션',
                maxPlayers: 8,
                autoMatch: Boolean(options.autoMatch),
                inviteOnly: Boolean(options.inviteOnly),
                invitePassword: options.invitePassword,
            }),
        });
        return session.sessionId;
    }

    async joinRoom(roomId: string, invitePassword?: string): Promise<void> {
        await request<RoomDocument>(`/api/sessions/${roomId}/join`, {
            method: 'POST',
            body: JSON.stringify({ invitePassword }),
        });
    }

    async leaveRoom(roomId: string): Promise<void> {
        await request<void>(`/api/sessions/${roomId}/leave`, {
            method: 'POST',
        });
    }

    async heartbeatRoom(roomId: string): Promise<void> {
        await request<void>(`/api/sessions/${roomId}/heartbeat`, {
            method: 'POST',
        });
    }
}

export const roomService = new BackendRoomService();

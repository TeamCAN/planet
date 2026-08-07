import { getIdToken } from '@/features/accounts/auth/services/authService';
import { apiBaseUrl } from '@/global/utils/backendOrigin';
import type { RoomDocument } from '@/features/network/types';

export interface RoomOptions {
    autoMatch?: boolean;
    inviteOnly?: boolean;
    invitePassword?: string;
}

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

export interface IRoomService {
    listRooms(): Promise<RoomDocument[]>;
    getRoom(roomId: string): Promise<RoomDocument>;
    leaveRoom(roomId: string): Promise<void>;
}

export class BackendRoomService implements IRoomService {
    async listRooms(): Promise<RoomDocument[]> {
        return request<RoomDocument[]>('/api/sessions');
    }

    async getRoom(roomId: string): Promise<RoomDocument> {
        return request<RoomDocument>(`/api/sessions/${roomId}`);
    }

    async leaveRoom(roomId: string): Promise<void> {
        await request<void>(`/api/sessions/${roomId}/leave`, {
            method: 'POST',
        });
    }
}

export const roomService = new BackendRoomService();

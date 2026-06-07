import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/db/firebase/config';
import { firestoreService } from '@/global/services/firestoreService';

interface RoomDocument {
    roomId: string;
    roomName: string;
    hostPeerId: string;
    members: string[]; // 참가 순서 유지 (index 0 = 가장 오래된 멤버)
    createdAt: number;
    updatedAt: number;
}

const roomDb = firestoreService<RoomDocument>('rooms');

export interface IRoomService {
    createRoom(roomName: string, myPeerId: string): Promise<string>;
    joinRoom(roomId: string, myPeerId: string): Promise<string>;
    leaveRoom(roomId: string, myPeerId: string): Promise<void>;
    listenToRoomChanges(roomId: string, onHostChange: (newHostPeerId: string) => void): () => void;
    promoteToHost(roomId: string, myPeerId: string): Promise<void>;
    checkAndPromote(roomId: string, oldHostPeerId: string, myPeerId: string): Promise<boolean>;
}

export class FirebaseRoomService implements IRoomService {
    async createRoom(roomName: string, myPeerId: string): Promise<string> {
        const roomId = crypto.randomUUID();
        await roomDb.create(roomId, {
            roomId,
            roomName: roomName || '내 방',
            hostPeerId: myPeerId,
            members: [myPeerId],
            createdAt: Date.now(),
            updatedAt: Date.now(),
        });
        return roomId;
    }

    async joinRoom(roomId: string, myPeerId: string): Promise<string> {
        const room = await roomDb.get(roomId);
        if (!room) throw new Error(`방을 찾을 수 없습니다: ${roomId}`);
        if (!room.members.includes(myPeerId)) {
            await roomDb.update(roomId, {
                members: [...room.members, myPeerId],
                updatedAt: Date.now(),
            });
        }
        return room.hostPeerId;
    }

    async leaveRoom(roomId: string, myPeerId: string): Promise<void> {
        const room = await roomDb.get(roomId);
        if (!room) return;
        const members = room.members.filter(id => id !== myPeerId);
        if (members.length === 0) {
            await roomDb.remove(roomId);
            return;
        }
        const updatePayload: Partial<RoomDocument> = { members, updatedAt: Date.now() };
        // 호스트가 나가면 가장 오래된 멤버가 새 호스트
        if (room.hostPeerId === myPeerId) {
            updatePayload.hostPeerId = members[0];
        }
        await roomDb.update(roomId, updatePayload);
    }

    listenToRoomChanges(roomId: string, onHostChange: (newHostPeerId: string) => void): () => void {
        const roomRef = doc(db, 'rooms', roomId);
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

    async promoteToHost(roomId: string, myPeerId: string): Promise<void> {
        await roomDb.update(roomId, { hostPeerId: myPeerId, updatedAt: Date.now() });
    }

    // 구 호스트 이탈 시 가장 오래된 클라이언트를 새 호스트로 승격
    // 동시 호출 시 members[0]인 클라이언트만 실제로 업데이트
    async checkAndPromote(roomId: string, oldHostPeerId: string, myPeerId: string): Promise<boolean> {
        const room = await roomDb.get(roomId);
        if (!room) return false;
        if (room.hostPeerId !== oldHostPeerId) return false; // 이미 다른 클라이언트가 처리
        const members = room.members.filter(id => id !== oldHostPeerId);
        if (members.length === 0) {
            await roomDb.remove(roomId);
            return false;
        }
        if (members[0] !== myPeerId) return false; // 내 차례 아님
        await roomDb.update(roomId, {
            members,
            hostPeerId: myPeerId,
            updatedAt: Date.now(),
        });
        return true;
    }
}

export const roomService = new FirebaseRoomService();

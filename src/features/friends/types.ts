export interface FriendInfo {
  uid: string;
  displayName: string;
  addedAt: number;
}

export interface FriendRequest {
  fromUid: string;
  fromName: string;
  sentAt: number;
}

export interface FriendList {
  friends: FriendInfo[];
}

export interface FriendRequestList {
  incoming: FriendRequest[];
}

export interface DirectMessage {
  id: string;
  senderId: string;
  senderName: string;
  content: string;
  timestamp: number;
  read: boolean;
}

export interface UserPresence {
  uid: string;
  online: boolean;
  lastSeen: number;
}

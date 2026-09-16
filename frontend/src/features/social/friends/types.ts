// Basic info about a confirmed friend
export interface FriendInfo {
  uid: string;
  displayName: string;
  addedAt: number;
}

// A pending friend request sent by another user
export interface FriendRequest {
  fromUid: string;
  fromName: string;
  sentAt: number;
}

// Wrapper for a user's full friend list
export interface FriendList {
  friends: FriendInfo[];
}

// Wrapper for a user's incoming (received) friend requests
export interface FriendRequestList {
  incoming: FriendRequest[];
}

// A single direct message between two users
export interface DirectMessage {
  id: string;
  senderId: string;
  senderName?: string; // 구버전 Firestore 데이터 호환용 — 신규 저장 시 미포함
  content: string;
  timestamp: number;
  read: boolean;
}

// Online/offline presence status for a user
export interface UserPresence {
  uid: string;
  online: boolean;
  lastSeen: number;
}

// Error codes for known failure cases in friend-related operations
export type FriendErrorCode =
  | "ALREADY_FRIENDS"
  | "REQUEST_ALREADY_SENT"
  | "REQUEST_NOT_FOUND"
  | "FRIEND_NOT_FOUND"
  | "TRANSACTION_FAILED";

// Custom error type carrying a specific FriendErrorCode plus optional cause
export class FriendServiceError extends Error {
  public readonly code: FriendErrorCode;
  public readonly cause?: unknown;

  constructor(
    code: FriendErrorCode,
    message: string,
    cause?: unknown,
  ) {
    super(message);
    this.code = code;
    this.cause = cause;
    this.name = "FriendServiceError";
  }
}

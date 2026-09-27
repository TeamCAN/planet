export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  lastEntryNickname: string;
  photoURL: string;
  createdAt: number;
  lastLoginAt: number;
  peerId?: string;
}

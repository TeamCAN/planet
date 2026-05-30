export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  createdAt: number;
  lastLoginAt: number;
  peerId?: string;
}

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  role: 'admin' | 'player';
}

export interface AuthSession {
  user: AuthUser;
  useAdmin: boolean;
}

export interface AuthCredentials {
  email: string;
  password: string;
}

export type AuthProviderType = "google" | "github";

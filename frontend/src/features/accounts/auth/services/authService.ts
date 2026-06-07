import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  signInWithPopup,
  sendPasswordResetEmail,
  updateProfile,
  type UserCredential,
} from "firebase/auth";
import { auth } from "@/db/firebase/config";
import { authErrorMessages } from "@/features/accounts/auth/constants";
import { createAuthProvider } from "@/features/accounts/auth/services/authProviderFactory";
import { writeLog } from "@/features/accounts/logs/services/logService";
import type { AuthProviderType, AuthUser } from "@/features/accounts/auth/types";

const normalizeError = (err: unknown): never => {
  const code = (err as { code?: string }).code ?? "";
  const message = authErrorMessages[code] ?? "알 수 없는 오류가 발생했습니다.";
  throw new Error(message);
};

const toAuthUser = (credential: UserCredential): AuthUser => ({
  uid: credential.user.uid,
  email: credential.user.email,
  displayName: credential.user.displayName,
  photoURL: credential.user.photoURL,
});

export const signIn = async (email: string, password: string): Promise<AuthUser> => {
  try {
    const credential = await signInWithEmailAndPassword(auth, email, password);
    const user = toAuthUser(credential);
    writeLog(user.uid, "info", "auth", "이메일 로그인", email).catch(console.error);
    return user;
  } catch (err) {
    return normalizeError(err);
  }
};

export const signUp = async (email: string, password: string): Promise<AuthUser> => {
  try {
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    const displayName = email.split("@")[0];
    await updateProfile(credential.user, { displayName });
    return toAuthUser(credential);
  } catch (err) {
    return normalizeError(err);
  }
};

export const signOut = async (): Promise<void> => {
  try {
    await firebaseSignOut(auth);
  } catch (err) {
    return normalizeError(err);
  }
};

export const signInWithProvider = async (providerType: AuthProviderType): Promise<AuthUser> => {
  try {
    const provider = createAuthProvider(providerType);
    const credential = await signInWithPopup(auth, provider);
    const user = toAuthUser(credential);
    writeLog(user.uid, "info", "auth", `${providerType} 로그인`, user.email ?? "").catch(console.error);
    return user;
  } catch (err) {
    return normalizeError(err);
  }
};

export const resetPassword = async (email: string): Promise<void> => {
  try {
    await sendPasswordResetEmail(auth, email);
  } catch (err) {
    return normalizeError(err);
  }
};

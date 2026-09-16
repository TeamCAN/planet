import type { AuthProviderType } from "@/features/accounts/auth/types";

// Maps Firebase Auth error codes to localized (Korean) user-facing messages.
export const authErrorMessages: Record<string, string> = {
  "auth/email-already-in-use": "이미 사용 중인 이메일입니다.",
  "auth/invalid-email": "잘못된 이메일 형식입니다.",
  "auth/weak-password": "비밀번호는 최소 6자 이상이어야 합니다.",
  "auth/user-not-found": "등록되지 않은 이메일입니다.",
  "auth/wrong-password": "비밀번호가 일치하지 않습니다.",
  "auth/invalid-credential": "잘못된 이메일 또는 비밀번호입니다.",
  "auth/too-many-requests": "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
  "auth/popup-closed-by-user": "로그인 창이 닫혔습니다.",
  "auth/account-exists-with-different-credential": "다른 로그인 방식으로 가입된 이메일입니다.",
};

// No social providers are enabled yet; add entries here to surface their buttons in the UI.
export const supportedProviders: AuthProviderType[] = [];

export const providerLabels: Record<AuthProviderType, string> = {
  google: "Google",
  github: "GitHub",
};

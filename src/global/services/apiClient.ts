/**
 * Spring 백엔드 호출용 fetch 래퍼.
 *
 *  - VITE_API_BASE_URL 가 비어 있으면 동일 오리진을 가정한다.
 *  - withAuth=true 인 경우 현재 Firebase 사용자에서 ID 토큰을 가져와 Authorization 헤더에 붙인다.
 *  - 서버 에러 응답이 {"code": "auth/..."} 또는 {"message": "..."} 형태라고 가정하고
 *    해당 code/message를 Error.message 로 던진다 — Firebase SDK 에러 코드와 동일한 키를
 *    그대로 쓰므로 기존 authErrorMessages 매핑이 그대로 동작한다.
 */
import { auth } from "@/db/firebase/config";

const BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  withAuth?: boolean;
}

const getIdToken = async (): Promise<string | null> => {
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken();
};

export const apiRequest = async <T = unknown>(
  path: string,
  { method = "GET", body, withAuth = false }: RequestOptions = {},
): Promise<T> => {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";

  if (withAuth) {
    const token = await getIdToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "include",
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  const parsed = text ? safeParse(text) : null;

  if (!res.ok) {
    const code =
      (parsed && typeof parsed === "object" && "code" in parsed && typeof parsed.code === "string"
        ? parsed.code
        : undefined) ??
      (parsed && typeof parsed === "object" && "message" in parsed && typeof parsed.message === "string"
        ? parsed.message
        : undefined) ??
      `HTTP ${res.status}`;
    const err = new Error(code) as Error & { code?: string };
    err.code = code;
    throw err;
  }

  return parsed as T;
};

const safeParse = (s: string): unknown => {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
};

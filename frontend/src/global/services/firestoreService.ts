/**
 * 제네릭 Firestore CRUD 팩토리
 * 컬렉션 이름과 타입만 지정하면 CRUD 함수를 자동 생성한다.
 *
 * 사용 예시:
 *   const userDb = firestoreService<UserProfile>('users');
 *   await userDb.create(uid, userData);
 *   const user = await userDb.get(uid);
 */

import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs,
  type WhereFilterOp,
  type DocumentData,
} from "firebase/firestore";
import { db } from "@/db/firebase/firestore";

/** Firestore 쿼리 필터 조건 */
export interface QueryFilter {
  field: string;
  operator: WhereFilterOp;
  value: unknown;
}

export const firestoreService = <T extends DocumentData>(collectionName: string) => {
  const colRef = collection(db, collectionName);

  /** 문서 생성 (동일 ID가 존재하면 덮어쓰기) */
  const create = async (id: string, data: T): Promise<void> => {
    await setDoc(doc(db, collectionName, id), data);
  };

  /** ID로 문서 조회 (존재하지 않으면 null 반환) */
  const get = async (id: string): Promise<T | null> => {
    const snapshot = await getDoc(doc(db, collectionName, id));
    if (!snapshot.exists()) return null;
    return snapshot.data() as T;
  };

  /** 문서 부분 업데이트 (지정한 필드만 변경) */
  const update = async (id: string, data: Partial<T>): Promise<void> => {
    await updateDoc(doc(db, collectionName, id), data as DocumentData);
  };

  /** 문서 삭제 */
  const remove = async (id: string): Promise<void> => {
    await deleteDoc(doc(db, collectionName, id));
  };

  /** 필터 조건으로 문서 목록 조회 */
  const queryByFilters = async (filters: QueryFilter[]): Promise<T[]> => {
    const constraints = filters.map((f) => where(f.field, f.operator, f.value));
    const q = query(colRef, ...constraints);
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => d.data() as T);
  };

  return { create, get, update, remove, queryByFilters };
};

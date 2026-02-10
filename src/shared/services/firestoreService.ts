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
import { db } from "@/firebase/config";

export interface QueryFilter {
  field: string;
  operator: WhereFilterOp;
  value: unknown;
}

export const firestoreService = <T extends DocumentData>(collectionName: string) => {
  const colRef = collection(db, collectionName);

  const create = async (id: string, data: T): Promise<void> => {
    await setDoc(doc(db, collectionName, id), data);
  };

  const get = async (id: string): Promise<T | null> => {
    const snapshot = await getDoc(doc(db, collectionName, id));
    if (!snapshot.exists()) return null;
    return snapshot.data() as T;
  };

  const update = async (id: string, data: Partial<T>): Promise<void> => {
    await updateDoc(doc(db, collectionName, id), data as DocumentData);
  };

  const remove = async (id: string): Promise<void> => {
    await deleteDoc(doc(db, collectionName, id));
  };

  const queryByFilters = async (filters: QueryFilter[]): Promise<T[]> => {
    const constraints = filters.map((f) => where(f.field, f.operator, f.value));
    const q = query(colRef, ...constraints);
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => d.data() as T);
  };

  return { create, get, update, remove, queryByFilters };
};

import { getFirestore } from "firebase/firestore";
import { app } from "./config";

/** Firestore Database 인스턴스 */
export const db = getFirestore(app);

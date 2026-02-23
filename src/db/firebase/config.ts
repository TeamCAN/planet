/**
 * Firebase 앱 초기화 및 서비스 인스턴스 생성
 * .env 파일에서 환경변수를 읽어 Firebase를 설정한다.
 * 다른 모듈은 여기서 export된 auth, db만 import하여 사용한다.
 */

import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// .env 파일에서 Firebase 설정값을 읽어온다 (VITE_ 접두사 필수)
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);

/** Firebase Authentication 인스턴스 */
export const auth = getAuth(app);

/** Firestore Database 인스턴스 */
export const db = getFirestore(app);

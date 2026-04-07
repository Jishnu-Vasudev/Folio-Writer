// ─── firebase.js ─────────────────────────────────────────────────────────────
// Replace the placeholder values below with your own Firebase project config.
// See README or the setup guide for instructions.

import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  onSnapshot,
  collection,
  getDocs,
  deleteDoc,
  serverTimestamp,
} from "firebase/firestore";
import {
  getAuth,
  signInAnonymously,
  onAuthStateChanged,
} from "firebase/auth";

// ──────────────────────────────────────────────────────────────────────────────
// 🔴 REPLACE THESE with your Firebase project settings
// (Firebase Console → Project Settings → Your apps → SDK setup and configuration)
// ──────────────────────────────────────────────────────────────────────────────
// Import the functions you need from the SDKs you need

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyDkn2rpkXCxs51WCyZvcOsINaCDpE5yGn0",
  authDomain: "folio-writer.firebaseapp.com",
  projectId: "folio-writer",
  storageBucket: "folio-writer.firebasestorage.app",
  messagingSenderId: "1003120099431",
  appId: "1:1003120099431:web:445bf2bdf29543bc1494c2",
  measurementId: "G-7J7QNTLWDQ"
};

// ──────────────────────────────────────────────────────────────────────────────
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
const analytics = getAnalytics(app);

// ── Auth helpers ──────────────────────────────────────────────────────────────
export const signInUser = () => signInAnonymously(auth);

export const onAuthReady = (callback) => onAuthStateChanged(auth, callback);

// ── Firestore helpers ─────────────────────────────────────────────────────────

/** Save the entire library object under the user's UID */
export const saveLibrary = async (uid, library) => {
  if (!uid) return;
  const ref = doc(db, "users", uid, "data", "library");
  await setDoc(ref, { ...library, updatedAt: serverTimestamp() });
};

/** Load the library once */
export const loadLibrary = async (uid) => {
  if (!uid) return null;
  const ref = doc(db, "users", uid, "data", "library");
  const snap = await getDoc(ref);
  return snap.exists() ? snap.data() : null;
};

/** Subscribe to library changes in real time */
export const subscribeLibrary = (uid, callback) => {
  if (!uid) return () => {};
  const ref = doc(db, "users", uid, "data", "library");
  return onSnapshot(ref, (snap) => {
    if (snap.exists()) callback(snap.data());
  });
};

/** Save AI config separately (no novel content mixed in) */
export const saveAiConfig = async (uid, config) => {
  if (!uid) return;
  const ref = doc(db, "users", uid, "data", "aiConfig");
  await setDoc(ref, { ...config, updatedAt: serverTimestamp() });
};

export const loadAiConfig = async (uid) => {
  if (!uid) return null;
  const ref = doc(db, "users", uid, "data", "aiConfig");
  const snap = await getDoc(ref);
  return snap.exists() ? snap.data() : null;
};

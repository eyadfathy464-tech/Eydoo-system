// firebase-config.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-app.js";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  setDoc,
  getDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBWjzYStIFn6DNMk-XAEFGPfhCmKRfBEWg",
  authDomain: "pos-eyad-branches.firebaseapp.com",
  projectId: "pos-eyad-branches",
  storageBucket: "pos-eyad-branches.firebasestorage.app",
  messagingSenderId: "714304241162",
  appId: "1:714304241162:web:f3aedb243eb5cf87aae9f3",
  measurementId: "G-J6W5JENBJJ"
};

// تهيئة التطبيق وقاعدة البيانات مع كاش محلي متعدد التبويبات
const app = initializeApp(firebaseConfig);

const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager()
  })
});

export {
  app,
  db,
  doc,
  setDoc,
  getDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  serverTimestamp
};

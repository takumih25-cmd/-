import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyDnorpfufdlhEnXru9Ncj4sCmcMnokjPaQ",
    authDomain: "opencampus-honda.firebaseapp.com",
    projectId: "opencampus-honda",
    storageBucket: "opencampus-honda.firebasestorage.app",
    messagingSenderId: "1007059865214",
    appId: "1:1007059865214:web:45d12a237a839ff067122f",
    measurementId: "G-1LH2240Q77"
};

// 初期化して他のファイルで使えるようにエクスポート
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
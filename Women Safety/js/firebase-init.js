/* =====================================================
   Firebase connection (the ONLY file with the config
   and the Firebase version number).
   Every other module imports what it needs from here.
   Needs the site to be opened through Live Server / a
   web server (modules do not work from file://).
   ===================================================== */

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
    getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
    updateProfile, signOut, sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
    getFirestore, doc, setDoc, getDoc, getDocs, addDoc, updateDoc, deleteDoc,
    collection, query, where, orderBy, limit, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyAixxG92hloyZzMnjBqY8USfCTj5H2f39A",
    authDomain: "safeher-9d67a.firebaseapp.com",
    projectId: "safeher-9d67a",
    storageBucket: "safeher-9d67a.firebasestorage.app",
    messagingSenderId: "188575320560",
    appId: "1:188575320560:web:3ac754f1054aea52ecf535"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

export {
    app, auth, db,
    onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
    updateProfile, signOut, sendPasswordResetEmail,
    doc, setDoc, getDoc, getDocs, addDoc, updateDoc, deleteDoc,
    collection, query, where, orderBy, limit, onSnapshot, serverTimestamp
};

// Bundled by scripts/build.mjs into www/firebase.js, so the app needs no CDN.
import { initializeApp } from 'firebase/app';
import { initializeAuth, signInAnonymously, onAuthStateChanged, setPersistence, indexedDBLocalPersistence, browserLocalPersistence } from 'firebase/auth';
import { getFirestore, doc, getDoc, setDoc, deleteDoc, collection, addDoc, onSnapshot, query, where, orderBy, serverTimestamp, Timestamp } from 'firebase/firestore';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';

window.TMFB = {
  initializeApp, initializeAuth, signInAnonymously, onAuthStateChanged, setPersistence, indexedDBLocalPersistence, browserLocalPersistence,
  getFirestore, doc, getDoc, setDoc, deleteDoc, collection, addDoc, onSnapshot, query, where, orderBy, serverTimestamp, Timestamp,
  getStorage, ref, uploadBytes, getDownloadURL
};

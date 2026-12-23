// FaithConnect Firebase Web SDK Integration (faithconnect-8cb01)
// Uses official Firebase modular CDN imports — zero build step required.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import { getAnalytics, isSupported as analyticsSupported } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-analytics.js';
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut as fbSignOut,
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import {
  getFirestore,
  doc,
  setDoc,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyCocumHKDgfxr9HMWG0NxExckG4wWFrlhQ',
  authDomain: 'faithconnect-8cb01.firebaseapp.com',
  projectId: 'faithconnect-8cb01',
  storageBucket: 'faithconnect-8cb01.firebasestorage.app',
  messagingSenderId: '857878322175',
  appId: '1:857878322175:web:f1e9d727a8174f602c65ca',
  measurementId: 'G-CFP9KZD8QB',
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
let analytics = null;

analyticsSupported()
  .then((ok) => {
    if (ok) analytics = getAnalytics(app);
  })
  .catch(() => {});

async function trySendVerificationEmail(email, tempPassword) {
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, tempPassword);
    await sendEmailVerification(cred.user);
    return { ok: true, uid: cred.user.uid, emailSent: true };
  } catch (err) {
    // If user already exists in Firebase Auth, sign in and resend verification if needed
    if (err && err.code === 'auth/email-already-in-use') {
      try {
        const cred = await signInWithEmailAndPassword(auth, email, tempPassword);
        if (!cred.user.emailVerified) await sendEmailVerification(cred.user);
        return { ok: true, uid: cred.user.uid, emailSent: !cred.user.emailVerified, alreadyExists: true };
      } catch (inner) {
        return { ok: false, code: inner?.code || err.code, message: inner?.message || err.message };
      }
    }
    return { ok: false, code: err?.code || 'unknown', message: err?.message || 'Firebase Auth unavailable' };
  }
}

async function trySendPasswordReset(email) {
  try {
    await sendPasswordResetEmail(auth, email);
    return { ok: true, emailSent: true };
  } catch (err) {
    return { ok: false, code: err?.code || 'unknown', message: err?.message || 'Firebase reset failed' };
  }
}

async function syncCustomerProfile(user) {
  if (!user || !user.email) return { ok: false };
  try {
    const key = String(user.email || user.id).replace(/[^a-zA-Z0-9._-]/g, '_');
    await setDoc(doc(db, 'faithconnect_customers', key), {
      local_id: user.id || null,
      name: user.name || '',
      email: user.email || '',
      phone: user.phone || '',
      religion: user.religion || null,
      email_verified: Boolean(user.email_verified),
      updated_at: serverTimestamp(),
    }, { merge: true });
    return { ok: true };
  } catch (err) {
    return { ok: false, code: err?.code || 'unknown', message: err?.message || '' };
  }
}

window.FaithFirebase = {
  ready: true,
  projectId: firebaseConfig.projectId,
  authDomain: firebaseConfig.authDomain,
  measurementId: firebaseConfig.measurementId,
  hasAnalytics: () => Boolean(analytics),
  auth,
  db,
  trySendVerificationEmail,
  trySendPasswordReset,
  syncCustomerProfile,
  signOut: () => fbSignOut(auth).catch(() => {}),
};

window.dispatchEvent(new CustomEvent('faithconnect:firebase-ready', { detail: { projectId: firebaseConfig.projectId } }));

// FaithConnect Firebase Web SDK Integration (faithconnect-8cb01)
// Real Email Verification & Password Reset via Firebase Auth + Firestore mirroring.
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
  .then((ok) => { if (ok) analytics = getAnalytics(app); })
  .catch(() => {});

function friendlyAuthError(err, fallback = 'Authentication failed.') {
  const code = err?.code || '';
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is disabled in Firebase Console (faithconnect-8cb01). Please enable it under Authentication → Sign-in method → Email/Password → Save. (Existing users can use Password Login.)';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This website domain is not authorized in Firebase Console. Add it under Authentication → Settings → Authorized domains.';
  }
  if (code === 'auth/weak-password') return 'Password must be at least 6 characters long.';
  if (code === 'auth/invalid-email') return 'Please enter a valid email address.';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') return 'Incorrect email or password.';
  if (code === 'auth/too-many-requests') return 'Too many attempts. Please wait a minute and try again.';
  return err?.message || fallback;
}

async function registerAndSendEmail(email, password) {
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await sendEmailVerification(cred.user);
    const idToken = await cred.user.getIdToken(true);
    return { ok: true, uid: cred.user.uid, emailVerified: cred.user.emailVerified, idToken, emailSent: true };
  } catch (err) {
    if (err && err.code === 'auth/email-already-in-use') {
      try {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        if (!cred.user.emailVerified) {
          await sendEmailVerification(cred.user);
        }
        const idToken = await cred.user.getIdToken(true);
        return {
          ok: true,
          uid: cred.user.uid,
          emailVerified: cred.user.emailVerified,
          idToken,
          emailSent: !cred.user.emailVerified,
          alreadyExists: true,
        };
      } catch (inner) {
        return { ok: false, code: inner?.code || err.code, message: friendlyAuthError(inner, err.message) };
      }
    }
    return { ok: false, code: err?.code || 'unknown', message: friendlyAuthError(err, 'Could not send verification email.') };
  }
}

async function reloadAndGetIdToken() {
  const user = auth.currentUser;
  if (!user) return { ok: false, error: 'Session expired. Please sign in with your email and password.' };
  await user.reload();
  const idToken = await user.getIdToken(true);
  return { ok: true, emailVerified: Boolean(user.emailVerified), email: user.email, uid: user.uid, idToken };
}

async function resendEmailVerification() {
  const user = auth.currentUser;
  if (!user) return { ok: false, error: 'Please submit your email & password first to resend.' };
  await sendEmailVerification(user);
  return { ok: true };
}

async function signInFirebase(email, password) {
  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    await cred.user.reload();
    const idToken = await cred.user.getIdToken(true);
    return { ok: true, emailVerified: Boolean(cred.user.emailVerified), uid: cred.user.uid, idToken };
  } catch (err) {
    return { ok: false, code: err?.code || 'unknown', message: friendlyAuthError(err, 'Firebase sign-in failed.') };
  }
}

async function trySendVerificationEmail(email, password) {
  return registerAndSendEmail(email, password);
}

async function trySendPasswordReset(email) {
  try {
    await sendPasswordResetEmail(auth, email);
    return { ok: true, emailSent: true };
  } catch (err) {
    return { ok: false, code: err?.code || 'unknown', message: friendlyAuthError(err, 'Firebase reset failed.') };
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
  registerAndSendEmail,
  reloadAndGetIdToken,
  resendEmailVerification,
  signInFirebase,
  trySendVerificationEmail,
  trySendPasswordReset,
  syncCustomerProfile,
  signOut: () => fbSignOut(auth).catch(() => {}),
};

window.dispatchEvent(new CustomEvent('faithconnect:firebase-ready', { detail: { projectId: firebaseConfig.projectId } }));

/* Firebase login + Firestore sync. The SDK loads only when reachable; without it the app stays local. */
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAWbE4Oa5ATn9NJfk5xw3NI7TQA86M7vNI',
  authDomain: 'id-card-studio-bcaf1.firebaseapp.com',
  projectId: 'id-card-studio-bcaf1',
  storageBucket: 'id-card-studio-bcaf1.firebasestorage.app',
  messagingSenderId: '341560759064',
  appId: '1:341560759064:web:f32d602888d8eba720846d'
};
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';
const Cloud = (() => {
  let A, F, auth, db;
  const wait = (p, ms = 20000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej({ code: 'timeout' }), ms))]);
  const MESSAGES = {
    'auth/email-already-in-use': 'Is email se account pehle se hai, Login karein',
    'auth/invalid-credential': 'Email ya password galat hai',
    'auth/wrong-password': 'Email ya password galat hai',
    'auth/user-not-found': 'Email ya password galat hai',
    'auth/invalid-email': 'Email sahi nahi hai',
    'auth/weak-password': 'Password kam se kam 6 characters ka rakhein',
    'auth/too-many-requests': 'Bahut koshish ho gayi, thodi der baad try karein',
    'auth/network-request-failed': 'Internet check karein',
    'auth/popup-closed-by-user': 'Google window band ho gayi', 'auth/popup-blocked': 'Browser ne popup roka, popup allow karein', 'auth/requires-recent-login': 'Ek baar logout karke dobara login karein',
    'auth/account-exists-with-different-credential': 'Is email se pehle doosre tareeke se account bana hai',
    'auth/operation-not-allowed': 'Firebase mein Email/Password sign-in on nahi hai',
    'auth/unauthorized-domain': 'Ye domain Firebase Authorized domains mein nahi hai',
    'permission-denied': 'Permission nahi mili: Firestore Rules check karein',
    'not-found': 'Firestore Database abhi bana nahi hai',
    'unavailable': 'Server tak nahi pahunch paye, internet check karein',
    'timeout': 'Server ne jawab nahi diya. Internet aur Firestore Database check karein',
    'resource-exhausted': 'Aaj ka free quota khatam ho gaya'
  };
  const col = () => F.collection(db, 'users', auth.currentUser.uid, 'cards');
  const settingsDoc = () => F.doc(db, 'users', auth.currentUser.uid, 'meta', 'settings');
  return {
    sdk: () => ({ A, F, auth, db }),
    wait,
    ready: false,
    message: e => MESSAGES[e && e.code] || (e && e.message) || 'Kuch galat hua',
    async init(onUser) {
      try {
        const [app, a, f] = await wait(Promise.all(['app', 'auth', 'firestore'].map(n => import(SDK + 'firebase-' + n + '.js'))));
        A = a; F = f; const fb = app.initializeApp(FIREBASE_CONFIG); auth = A.getAuth(fb); db = F.getFirestore(fb);
        this.ready = true; A.onAuthStateChanged(auth, onUser); return true;
      } catch (e) { console.warn('Firebase load nahi hua', e); return false; }
    },
    signUp: (email, pass) => A.createUserWithEmailAndPassword(auth, email, pass),
    logIn: (email, pass) => A.signInWithEmailAndPassword(auth, email, pass),
    reset: email => A.sendPasswordResetEmail(auth, email),
    logOut: () => A.signOut(auth),
    async loadCards() {
      const snap = await wait(F.getDocs(col())), out = [];
      snap.forEach(d => { try { out.push({ at: d.data().updatedAt || 0, card: JSON.parse(d.data().json) }); } catch (e) { console.warn('Kharab card skip', d.id); } });
      return out.sort((a, b) => b.at - a.at).map(x => x.card);
    },
    saveCard(card, json) { return wait(F.setDoc(F.doc(col(), card.id), { json, updatedAt: Date.now() })); },
    removeCard: id => wait(F.deleteDoc(F.doc(col(), id))),
    async loadSettings() { const d = await wait(F.getDoc(settingsDoc())); return d.exists() ? JSON.parse(d.data().json) : {}; },
    saveSettings: obj => wait(F.setDoc(settingsDoc(), { json: JSON.stringify(obj), updatedAt: Date.now() }))
  };
})();

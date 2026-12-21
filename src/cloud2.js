/* account, verification and admin calls; uses the SDK handles kept by Cloud */
Object.assign(Cloud, {
  google() { const { A, auth } = this.sdk(); return A.signInWithPopup(auth, new A.GoogleAuthProvider()); },
  sendVerification() { const { A, auth } = this.sdk(); return A.sendEmailVerification(auth.currentUser); },
  async reauth(password) {
    const { A, auth } = this.sdk(), u = auth.currentUser;
    if (password === null) return A.reauthenticateWithPopup(u, new A.GoogleAuthProvider());
    return A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, password));
  },
  async deleteAccount() {
    const { A, F, auth, db } = this.sdk(), uid = auth.currentUser.uid;
    for (const [snapQuery] of [[F.query(F.collection(db, 'verify'), F.where('owner', '==', uid))], [F.collection(db, 'users', uid, 'cards')], [F.collection(db, 'users', uid, 'meta')]]) {
      const snap = await F.getDocs(snapQuery), refs = []; snap.forEach(d => refs.push(d.ref));
      for (const r of refs) await F.deleteDoc(r);
    }
    await F.deleteDoc(F.doc(db, 'users', uid));
    await A.deleteUser(auth.currentUser);
  },
  putRecord(vid, data) { const { F, db } = this.sdk(); return this.wait(F.setDoc(F.doc(db, 'verify', vid), data)); },
  dropRecord(vid) { const { F, db } = this.sdk(); return this.wait(F.deleteDoc(F.doc(db, 'verify', vid))); },
  async getRecord(vid) { const { F, db } = this.sdk(), d = await this.wait(F.getDoc(F.doc(db, 'verify', vid))); return d.exists() ? d.data() : null; },
  async getSite() { const { F, db } = this.sdk(), d = await this.wait(F.getDoc(F.doc(db, 'site', 'public')), 8000); return d.exists() ? d.data() : {}; },
  saveSite(data) { const { F, db } = this.sdk(); return this.wait(F.setDoc(F.doc(db, 'site', 'public'), data)); },
  profile(data) { const { F, auth, db } = this.sdk(); return this.wait(F.setDoc(F.doc(db, 'users', auth.currentUser.uid), data, { merge: true })); },
  async isAdmin() { const { F, auth, db } = this.sdk(); return (await this.wait(F.getDoc(F.doc(db, 'admins', auth.currentUser.uid)))).exists(); },
  async listUsers() {
    const { F, db } = this.sdk(), users = [], blocked = new Set();
    (await this.wait(F.getDocs(F.collection(db, 'users')))).forEach(d => users.push({ uid: d.id, ...d.data() }));
    (await this.wait(F.getDocs(F.collection(db, 'blocked')))).forEach(d => blocked.add(d.id));
    return users.map(u => ({ ...u, blocked: blocked.has(u.uid) }));
  },
  block(uid, on) { const { F, db } = this.sdk(), ref = F.doc(db, 'blocked', uid); return this.wait(on ? F.setDoc(ref, { at: Date.now() }) : F.deleteDoc(ref)); }
});

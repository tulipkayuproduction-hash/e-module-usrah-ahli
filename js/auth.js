/* =========================================================
   AUTH: Firebase Authentication (emel + kata laluan)
   - Jika APP_CONFIG.FIREBASE kosong, guna "mod demo"
     (akaun disimpan dalam peranti sahaja, untuk ujian).
   ========================================================= */
(function () {
  "use strict";
  const CFG = window.APP_CONFIG || {};
  const hasFirebase = !!(CFG.FIREBASE && CFG.FIREBASE.apiKey && window.firebase);

  const MSG = {
    "auth/invalid-email": "Format emel tidak sah.",
    "auth/missing-password": "Sila masukkan kata laluan.",
    "auth/weak-password": "Kata laluan terlalu lemah (sekurang-kurangnya 6 aksara).",
    "auth/email-already-in-use": "Emel ini sudah didaftarkan. Sila log masuk.",
    "auth/user-not-found": "Akaun tidak dijumpai. Sila daftar dahulu.",
    "auth/wrong-password": "Kata laluan salah.",
    "auth/invalid-credential": "Emel atau kata laluan salah.",
    "auth/invalid-login-credentials": "Emel atau kata laluan salah.",
    "auth/too-many-requests": "Terlalu banyak cubaan. Cuba lagi sebentar.",
    "auth/network-request-failed": "Tiada sambungan internet.",
    "auth/api-key-not-valid.-please-pass-a-valid-api-key.": "Konfigurasi Firebase tidak sah. Semak apiKey dalam js/config.js.",
    "auth/operation-not-allowed": "Log masuk emel belum diaktifkan dalam Firebase Console."
  };
  const friendly = (e) => MSG[e && e.code] || (e && e.message) || "Ralat tidak diketahui.";

  /* ---------- Mod Firebase ---------- */
  function firebaseImpl() {
    firebase.initializeApp(CFG.FIREBASE);
    const auth = firebase.auth();
    auth.languageCode = "ms";
    const toUser = (u) => u && { uid: u.uid, email: u.email, verified: u.emailVerified };
    return {
      mode: "firebase",
      onChange(cb) { auth.onAuthStateChanged((u) => cb(toUser(u))); },
      async signIn(email, pw) { const r = await auth.signInWithEmailAndPassword(email, pw); return toUser(r.user); },
      async signUp(email, pw, profile) {
        const r = await auth.createUserWithEmailAndPassword(email, pw);
        try { await r.user.updateProfile({ displayName: profile.nama }); } catch (e) {}
        try { await r.user.sendEmailVerification(); } catch (e) {}
        return toUser(r.user);
      },
      async reset(email) { await auth.sendPasswordResetEmail(email); },
      async resendVerify() { if (auth.currentUser) await auth.currentUser.sendEmailVerification(); },
      async signOut() { await auth.signOut(); },
      async token() { return auth.currentUser ? auth.currentUser.getIdToken() : ""; }
    };
  }

  /* ---------- Mod demo (tanpa Firebase) ---------- */
  function demoImpl() {
    const K = "emu_demo_accounts", S = "emu_demo_session";
    const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
    const set = (k, v) => localStorage.setItem(k, JSON.stringify(v));
    const err = (code) => { const e = new Error(MSG[code]); e.code = code; return e; };
    async function hash(s) {
      try {
        const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
        return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("");
      } catch (e) { return "p:" + btoa(unescape(encodeURIComponent(s))); }
    }
    let listener = () => {};
    const current = () => { const s = get(S, null); const a = get(K, {}); return s && a[s] ? { uid: a[s].uid, email: s, verified: true } : null; };
    return {
      mode: "demo",
      onChange(cb) { listener = cb; setTimeout(() => cb(current()), 0); },
      async signIn(email, pw) {
        email = email.trim().toLowerCase();
        const a = get(K, {});
        if (!/^\S+@\S+\.\S+$/.test(email)) throw err("auth/invalid-email");
        if (!a[email]) throw err("auth/user-not-found");
        if (a[email].h !== (await hash(pw))) throw err("auth/wrong-password");
        set(S, email); listener(current()); return current();
      },
      async signUp(email, pw) {
        email = email.trim().toLowerCase();
        const a = get(K, {});
        if (!/^\S+@\S+\.\S+$/.test(email)) throw err("auth/invalid-email");
        if ((pw || "").length < 6) throw err("auth/weak-password");
        if (a[email]) throw err("auth/email-already-in-use");
        a[email] = { uid: "demo-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), h: await hash(pw) };
        set(K, a); set(S, email); listener(current()); return current();
      },
      async reset() { throw new Error("Lupa kata laluan hanya berfungsi selepas Firebase disambungkan."); },
      async resendVerify() {},
      async signOut() { localStorage.removeItem(S); listener(null); },
      async token() { return ""; }
    };
  }

  window.AUTH = Object.assign(hasFirebase ? firebaseImpl() : demoImpl(), { friendly });
})();

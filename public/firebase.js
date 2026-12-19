/* =====================================================================
 *  YUMI. · firebase.js
 *  Login Google, role user/admin, dan setelan web dari Firestore.
 *  Dipakai index.html (script.js) DAN admin.html (admin.js).
 *
 *  YANG PERLU LU GANTI CUMA 2 BAGIAN DI BAWAH: ADMIN_EMAILS & FIREBASE_CONFIG
 * ===================================================================== */

// 1) EMAIL ADMIN. Email Google yang masuk list ini otomatis jadi admin pas login.
//    PENTING: list yang SAMA wajib ditulis juga di firestore.rules (fungsi adminEmails).
//    List di file ini cuma buat tampilan. Kunci aslinya ada di Firestore Rules.
export const ADMIN_EMAILS = [
  'rifakelihu@gmail.com',
];

// 2) CONFIG FIREBASE. Ambil dari Firebase Console > Project settings > Your apps > Web app.
//    Selama apiKey kosong, web jalan di mode tamu kaya biasa (login & admin mati).
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyB4YfQPnDgz3SMU6mTVfWn2kgPmcVwvQ3w',
  authDomain: 'yumi-web-b0bbf.firebaseapp.com',
  projectId: 'yumi-web-b0bbf',
  storageBucket: 'yumi-web-b0bbf.firebasestorage.app',
  messagingSenderId: '779549767998',
  appId: '1:779549767998:web:049777c211892900c2946f',
};

/* ============ dari sini ke bawah gak usah diubah ============ */
const SDK = 'https://www.gstatic.com/firebasejs/10.12.0/';
export const enabled = !!(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId && FIREBASE_CONFIG.appId);
export const isAdminEmail = email => ADMIN_EMAILS.map(e => e.trim().toLowerCase()).includes(String(email || '').toLowerCase());

// Setelan default kalau admin belum pernah nyimpen apa-apa
export const DEFAULT_SITE = {
  siteName: 'YUZI✦',
  requireLogin: true,
  maintenance: false,
  announcement: '',
  announcementTone: 'yellow',
  rateLimitPerMin: 30,
  defaultDailyLimit: 20,          // jatah download per hari buat role "user" (-1 = unli)
  // Role tambahan bikinan admin. admin & owner selalu unli. Contoh: { vip: { name: 'VIP', dailyLimit: 100, perMin: 20 } }
  roles: { premium: { name: 'PREMIUM', dailyLimit: 100, perMin: 60, toolLimit: 50 } },
  tools: { enabled: true, freeLimit: 5, off: [] },
  premium: { enabled: true, price: '', role: 'premium', perks: [] },
  music: { url: '', title: '', autoplay: false, volume: 0.5 },
  dev: { tiktok: '', whatsapp: '' },
  platforms: { tiktok: true, youtube: true, instagram: true, facebook: true, twitter: true, threads: true, pinterest: true, capcut: true, spotify: true, soundcloud: true, mediafire: true, gdrive: true, other: true },
};

// Peran bawaan. owner = email di ADMIN_EMAILS (gak bisa diubah siapa pun).
export const BASE_ROLES = { owner: { name: 'OWNER' }, admin: { name: 'ADMIN' }, user: { name: 'USER' } };
export const isStaff = (p) => !!p && (p.role === 'admin' || isAdminEmail(p.email));
export const roleOf = (p) => (!p ? 'user' : isAdminEmail(p.email) ? 'owner' : (p.role || 'user'));
export const roleName = (r, site) => (BASE_ROLES[r]?.name || site?.roles?.[r]?.name || String(r || 'user').toUpperCase());
// Jatah harian efektif: -1 = unli. Urutan: owner/admin > limit khusus user > limit role > default web
export function dailyLimitOf(p, site) {
  if (isStaff(p)) return -1;
  if (p && Number.isInteger(p.dailyLimit)) return p.dailyLimit;
  const r = p && site?.roles?.[p.role]; if (r && Number.isInteger(Number(r.dailyLimit)) && r.dailyLimit !== '') return Number(r.dailyLimit);
  return Number.isInteger(Number(site?.defaultDailyLimit)) ? Number(site.defaultDailyLimit) : 20;
}
export const maskEmail = (e) => { const [a, d] = String(e || '').split('@'); if (!d) return ''; return (a.length <= 2 ? a[0] + '*' : a[0] + '*'.repeat(Math.min(6, a.length - 2)) + a.slice(-1)) + '@' + d; };
// ID perangkat (dipakai admin buat liat 1 HP dipakai berapa akun)
export const deviceId = (() => { try { let d = localStorage.getItem('yumi_device'); if (!d) { d = (crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 24); localStorage.setItem('yumi_device', d); } return d; } catch { return 'unknown'; } })();

const A = window.YUMI_AUTH = {
  enabled, ready: false, user: null, profile: null, site: null, deviceId,
  helpers: { isStaff, roleOf, roleName, dailyLimitOf, maskEmail, isAdminEmail },
  saveProfile: async () => { throw new Error('Login dulu'); },
  login: async () => { throw new Error('Login Google belum diaktifin'); },
  logout: async () => {}, token: async () => null,
};

let fb = null; // { app, auth, db, f (fungsi firestore), a (fungsi auth) }
let readyResolve; export const ready = new Promise(r => (readyResolve = r)); // resolve setelah status login pertama ketahuan

function emit(name, detail) { window.dispatchEvent(new CustomEvent(name, { detail })); }

async function boot() {
  if (!enabled) { A.site = { ...DEFAULT_SITE, requireLogin: false }; emit('yumi:site', A.site); A.ready = true; readyResolve(A); emit('yumi:auth-ready'); return; }
  const [{ initializeApp }, a, f] = await Promise.all([
    import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js'),
  ]);
  const app = initializeApp(FIREBASE_CONFIG);
  const auth = a.getAuth(app);
  const db = f.getFirestore(app);
  fb = { app, auth, db, a, f };
  const provider = new a.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  A.login = async () => {
    try { await a.signInWithPopup(auth, provider); }
    catch (e) { if (/popup/i.test(e.code || '')) return a.signInWithRedirect(auth, provider); throw e; }
  };
  A.logout = () => a.signOut(auth);
  A.token = async () => (auth.currentUser ? auth.currentUser.getIdToken() : null);
  A.saveProfile = (data) => saveProfile(data);

  // Setelan publik (nama web, platform on/off, dll). Semua orang boleh baca, cuma admin yang boleh nulis.
  loadSite();

  let first = true;
  a.onAuthStateChanged(auth, async (user) => {
    A.user = user ? { uid: user.uid, name: user.displayName, email: user.email, photo: user.photoURL } : null;
    A.profile = null;
    if (user) {
      // tampilin data akun dari cache dulu biar Profil gak kedip kayak logout-login, baru disegerin dari Firestore
      const c = cachedProfile(); if (c && c.uid === user.uid) { A.profile = c.profile; emit('yumi:login', profileEvent()); }
      try { A.profile = await ensureUserDoc(user); localStorage.setItem(PCACHE, JSON.stringify({ uid: user.uid, profile: A.profile, user: profileEvent() })); }
      catch (e) { console.warn('[yumi] gagal baca/buat data user:', e.code || e.message); }
    } else localStorage.removeItem(PCACHE);
    emit(user ? 'yumi:login' : 'yumi:logout', user ? profileEvent() : null);
    if (first) { first = false; A.ready = true; readyResolve(A); emit('yumi:auth-ready'); }
  });
}

const PCACHE = 'yuuzi_profile';
function cachedProfile() { try { return JSON.parse(localStorage.getItem(PCACHE) || 'null'); } catch { return null; } }
// dipakai script.js pas halaman baru kebuka, sebelum Firebase selesai nyambung
export function cachedUser() {
  const c = cachedProfile(); const u = c?.user; return u || null;
}
function profileEvent() {
  const p = A.profile || {};
  return { ...A.user, name: p.displayName || A.user.name, username: p.username || '', role: roleOf({ ...p, email: A.user.email }), staff: isStaff({ ...p, email: A.user.email }), blocked: !!p.blocked, dailyLimit: dailyLimitOf({ ...p, email: A.user.email }, A.site) };
}

// Ganti nama tampilan & username. Username unik: dicatat di usernames/{username} -> { uid }
const USERNAME_RE = /^[a-z0-9_.]{3,20}$/;
async function saveProfile({ displayName, username }) {
  const { db, f } = fb; const uid = A.user?.uid; if (!uid) throw new Error('Login dulu');
  displayName = String(displayName || '').trim().slice(0, 40);
  username = String(username || '').trim().toLowerCase().replace(/^@/, '');
  if (!displayName) throw new Error('Nama gak boleh kosong');
  if (username && !USERNAME_RE.test(username)) throw new Error('Username 3-20 huruf kecil, angka, titik, atau _');
  const ref = f.doc(db, 'users', uid);
  await f.runTransaction(db, async (tx) => {
    const cur = (await tx.get(ref)).data() || {};
    const old = cur.username || '';
    const upd = { displayName };
    if (username !== old) {
      if (username) {
        const uref = f.doc(db, 'usernames', username); const taken = await tx.get(uref);
        if (taken.exists() && taken.data().uid !== uid) throw new Error('Username @' + username + ' udah dipakai orang');
        tx.set(uref, { uid });
      }
      if (old) tx.delete(f.doc(db, 'usernames', old));
      upd.username = username;
    }
    tx.update(ref, upd);
  });
  A.profile = { ...A.profile, displayName, username };
  emit('yumi:login', profileEvent());
}

// Bikin dokumen users/{uid} pas login pertama, atau update nama/foto/lastLogin kalau udah ada.
// Role SELALU dibaca dari Firestore, bukan dari localStorage.
async function ensureUserDoc(user) {
  const { db, f } = fb;
  const ref = f.doc(db, 'users', user.uid);
  const snap = await f.getDoc(ref);
  const admin = isAdminEmail(user.email);
  if (!snap.exists()) {
    await f.setDoc(ref, {
      email: user.email, displayName: (user.displayName || '').slice(0, 40), photoURL: user.photoURL || '',
      role: admin ? 'admin' : 'user', blocked: false, deviceIds: [deviceId],
      createdAt: f.serverTimestamp(), lastLoginAt: f.serverTimestamp(),
    });
  } else {
    // Nama TIDAK ditimpa lagi dari Google, biar nama yang diganti user tetap kepake
    const ids = snap.data().deviceIds || [];
    const upd = { photoURL: user.photoURL || '', lastLoginAt: f.serverTimestamp() };
    if (!ids.includes(deviceId)) upd.deviceIds = [...ids, deviceId].slice(-20);
    await f.updateDoc(ref, upd);
    if (admin && snap.data().role !== 'admin') await f.updateDoc(ref, { role: 'admin' });
  }
  const fresh = await f.getDoc(ref);
  return { uid: user.uid, ...fresh.data() };
}

async function loadSite() {
  try {
    const snap = await fb.f.getDoc(fb.f.doc(fb.db, 'public', 'site'));
    A.site = mergeSite(snap.exists() ? snap.data() : {});
  } catch (e) { console.warn('[yumi] setelan web gagal dimuat:', e.code || e.message); A.site = mergeSite({}); }
  emit('yumi:site', A.site);
}
// role PREMIUM bawaan ditambah sekali; abis admin nyimpen (rolesSeeded), role ngikut yang disimpen admin
export function mergeSite(d) { return { ...DEFAULT_SITE, ...d, roles: d.rolesSeeded ? (d.roles || {}) : { ...DEFAULT_SITE.roles, ...(d.roles || {}) }, tools: { ...DEFAULT_SITE.tools, ...(d.tools || {}) }, platforms: { ...DEFAULT_SITE.platforms, ...(d.platforms || {}) } }; }

// Dipakai admin.js
export function getFb() { return fb; }

boot().catch(e => {
  console.warn('[yumi] Firebase gagal dimuat:', e.message);
  A.enabled = false; A.site = { ...DEFAULT_SITE, requireLogin: false };
  emit('yumi:site', A.site); A.ready = true; readyResolve(A); emit('yumi:auth-ready');
});

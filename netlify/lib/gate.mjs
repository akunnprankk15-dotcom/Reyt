// Penjaga di server (Netlify Function). Jalan sebelum link diproses.
// Ngecek: login (token Google asli dari Firebase), blokir, platform on/off, rate limit.
// Aktif cuma kalau env FIREBASE_PROJECT_ID diisi di Netlify. Kalau kosong, web jalan kaya dulu (mode tamu).
import { createRemoteJWKSet, jwtVerify } from 'jose';

const PROJECT = process.env.FIREBASE_PROJECT_ID || '';
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const DEFAULT_SITE = { requireLogin: true, rateLimitPerMin: 30, defaultDailyLimit: 20, roles: { premium: { name: 'PREMIUM', dailyLimit: 100, perMin: 60, toolLimit: 50 } }, platforms: {}, tools: { enabled: true, freeLimit: 5, off: [] } };

export const gateEnabled = () => !!PROJECT;
// owner = email di ADMIN_EMAILS (public/firebase.js). Bisa ditimpa env OWNER_EMAILS (pisah koma).
const OWNERS = (process.env.OWNER_EMAILS || 'rifakelihu@gmail.com').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const isOwner = (user) => !!user?.email && OWNERS.includes(String(user.email).toLowerCase());
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });

// Firestore REST: ubah {fields:{x:{stringValue:..}}} jadi object biasa
function plain(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, plain(x)]));
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(plain);
  return null;
}
const docToObj = d => Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, plain(v)]));

// setelan publik, di-cache 30 detik per instance
let siteCache = { at: 0, v: DEFAULT_SITE };
async function getSite() {
  if (Date.now() - siteCache.at < 30000) return siteCache.v;
  try {
    const r = await fetch(`${FS}/public/site`, { signal: AbortSignal.timeout(5000) });
    const d = r.ok ? docToObj(await r.json()) : {};
    const v = { ...DEFAULT_SITE, ...d, roles: d.rolesSeeded ? (d.roles || {}) : { ...DEFAULT_SITE.roles, ...(d.roles || {}) }, tools: { ...DEFAULT_SITE.tools, ...(d.tools || {}) } };
    siteCache = { at: Date.now(), v };
  } catch { siteCache = { at: Date.now() - 20000, v: siteCache.v }; }
  return siteCache.v;
}

async function verifyToken(idToken) {
  const { payload } = await jwtVerify(idToken, JWKS, { issuer: `https://securetoken.google.com/${PROJECT}`, audience: PROJECT });
  return { uid: payload.sub, email: payload.email || '', token: idToken };
}

// baca users/{uid} PAKE TOKEN USER ITU SENDIRI (rules ngizinin baca dokumen sendiri)
async function getUserDoc(user) {
  const r = await fetch(`${FS}/users/${user.uid}`, { headers: { Authorization: 'Bearer ' + user.token }, signal: AbortSignal.timeout(5000) });
  if (r.status === 404) return null;
  if (!r.ok) throw fail(503, 'auth_check', 'Gagal ngecek akun. Coba lagi bentar.');
  return docToObj(await r.json());
}

// rate limit: Netlify Blobs (dibagi semua instance). Kalau gak ada, pakai memori.
const mem = new Map();
let blobStore;
async function store() {
  if (blobStore !== undefined) return blobStore;
  try { const { getStore } = await import('@netlify/blobs'); blobStore = getStore({ name: 'yumi-ratelimit', consistency: 'strong' }); await blobStore.get('_probe'); }
  catch { blobStore = null; }
  return blobStore;
}
// tanggal WITA (UTC+8) buat jatah harian
const dayKey = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
async function getCount(key) { const s = await store(); return s ? (Number(await s.get(key).catch(() => 0)) || 0) : (mem.get(key) || 0); }
async function setCount(key, n) { const s = await store(); s ? await s.set(key, String(n)).catch(() => {}) : mem.set(key, n); }

// Jatah harian efektif: -1 = unli. admin/owner unli, lalu limit khusus user, lalu role, lalu default
function dailyLimitOf(doc, site) {
  if (doc.role === 'admin') return -1;
  if (Number.isInteger(doc.dailyLimit)) return doc.dailyLimit;
  const r = site.roles?.[doc.role]; if (r && r.dailyLimit !== '' && r.dailyLimit != null && Number.isFinite(Number(r.dailyLimit))) return Math.trunc(Number(r.dailyLimit));
  return Number.isFinite(Number(site.defaultDailyLimit)) ? Math.trunc(Number(site.defaultDailyLimit)) : 20;
}

async function hit(key, max) {
  const now = Date.now(); const s = await store();
  let list = s ? ((await s.get(key, { type: 'json' }).catch(() => null)) || []) : (mem.get(key) || []);
  list = list.filter(t => now - t < 60000);
  if (list.length >= max) return { ok: false, wait: Math.ceil((60000 - (now - list[0])) / 1000) };
  list.push(now);
  s ? await s.setJSON(key, list).catch(() => {}) : mem.set(key, list);
  return { ok: true };
}

/**
 * Dipanggil sebelum resolve. Lempar error {status, code, message} kalau ditolak.
 * Balikin { user } (bisa null kalau tamu & login gak diwajibkan).
 */
export async function checkGate(req, platform) {
  if (!PROJECT) return { user: null };
  const site = await getSite();

  let user = null;
  const auth = req.headers.get('authorization') || '';
  if (auth.startsWith('Bearer ')) {
    try { user = await verifyToken(auth.slice(7)); }
    catch { throw fail(401, 'bad_token', 'Sesi login kedaluwarsa. Keluar terus login lagi.'); }
  }
  if (!user && site.requireLogin) throw fail(401, 'need_login', 'Download sekarang wajib login. Buka Profil > LOGIN GOOGLE.');

  const ip = req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anon';
  let doc = null;
  if (user) {
    doc = await getUserDoc(user);
    if (!doc) throw fail(403, 'no_profile', 'Data akun lu belum kebikin. Keluar terus login lagi.');
    if (doc.blocked) throw fail(403, 'blocked', 'Akun lu diblokir admin, jadi gak bisa download.');
    if (ip !== 'anon' && doc.lastIp !== ip) saveIp(user, ip); // buat deteksi multi-akun di Admin Panel
  }

  if (site.maintenance && !isOwner(user)) throw fail(503, 'maintenance', 'Web lagi maintenance. Balik lagi nanti ya.');
  if (site.platforms && site.platforms[platform] === false) throw fail(403, 'platform_off', `Download ${platform} lagi dimatiin sama admin.`);

  const staff = doc?.role === 'admin';
  const roleCfg = (doc && site.roles?.[doc.role]) || {};
  if (!staff) {
    const max = Math.min(1000, Math.max(1, Number(roleCfg.perMin) || Number(site.rateLimitPerMin) || 30));
    const r = await hit(user ? 'u_' + user.uid : 'ip_' + ip.replace(/[^a-z0-9]/gi, '_'), max);
    if (!r.ok) throw fail(429, 'rate_limit', `Terlalu banyak, tunggu bentar. Maksimal ${max} download per menit (${r.wait} detik lagi).`);
  }

  // jatah harian (cuma buat yang login)
  let quota = null;
  if (doc) {
    const limit = dailyLimitOf(doc, site);
    const key = 'd_' + dayKey() + '_' + user.uid;
    const used = await getCount(key);
    if (limit >= 0 && used >= limit) throw fail(429, 'daily_limit', `Jatah ${limit} download hari ini udah habis. Reset jam 00:00 WITA.`);
    quota = { limit, used, key };
  }
  return { user, quota };
}

// dipanggil setelah download sukses diproses
export async function countDaily(quota) {
  if (!quota) return null;
  const used = (await getCount(quota.key)) + 1; await setCount(quota.key, used);
  return { limit: quota.limit, used, left: quota.limit < 0 ? -1 : Math.max(0, quota.limit - used) };
}

async function saveIp(user, ip) {
  try {
    await fetch(`${FS}/users/${user.uid}?updateMask.fieldPaths=lastIp`, { method: 'PATCH', headers: { Authorization: 'Bearer ' + user.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { lastIp: { stringValue: ip.slice(0, 64) } } }), signal: AbortSignal.timeout(4000) });
  } catch {}
}

// Catat ke logs/ PAKE TOKEN USER (jadi tetap lewat Firestore Rules: cuma boleh bikin log sendiri)
export async function writeLog(user, data) {
  if (!PROJECT || !user) return;
  const s = (v, n) => ({ stringValue: String(v ?? '').slice(0, n) });
  const body = {
    writes: [{
      update: {
        name: `projects/${PROJECT}/databases/(default)/documents/logs/${crypto.randomUUID().replace(/-/g, '')}`,
        fields: { uid: s(user.uid, 128), email: s(user.email, 200), platform: s(data.platform, 30), url: s(data.source, 2000), title: s(data.title, 300), provider: s(data.provider, 60) },
      },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
      currentDocument: { exists: false },
    }],
  };
  try {
    const r = await fetch(`${FS}:commit`, { method: 'POST', headers: { Authorization: 'Bearer ' + user.token, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
    if (!r.ok) console.warn('[log] gagal', r.status, (await r.text()).slice(0, 200));
  } catch (e) { console.warn('[log] gagal', e.message); }
}

// GET /api/quota: sisa jatah hari ini buat user yang login (gak ngurangin jatah)
export async function quotaInfo(req) {
  if (!PROJECT) return { limit: -1, used: 0, left: -1, gate: false };
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) throw fail(401, 'need_login', 'Login dulu');
  let user; try { user = await verifyToken(auth.slice(7)); } catch { throw fail(401, 'bad_token', 'Sesi login kedaluwarsa'); }
  const [site, doc] = await Promise.all([getSite(), getUserDoc(user)]);
  if (!doc) throw fail(403, 'no_profile', 'Data akun belum ada');
  const limit = dailyLimitOf(doc, site); const used = await getCount('d_' + dayKey() + '_' + user.uid);
  return { limit, used, left: limit < 0 ? -1 : Math.max(0, limit - used), gate: true };
}

/* ===================== FITUR (tools kyzz) ===================== */
// jatah fitur per hari: owner/admin unli, lalu user.toolLimit, lalu role.toolLimit, lalu site.tools.freeLimit (default 5)
function toolLimitOf(doc, site) {
  if (doc.role === 'admin') return -1;
  if (Number.isInteger(doc.toolLimit)) return doc.toolLimit;
  const r = site.roles?.[doc.role]; if (r && r.toolLimit !== '' && r.toolLimit != null && Number.isFinite(Number(r.toolLimit))) return Math.trunc(Number(r.toolLimit));
  const d = Number(site.tools?.freeLimit); return Number.isFinite(d) ? Math.trunc(d) : 5;
}
async function authUser(req) {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) throw fail(401, 'need_login', 'Fitur wajib login. Buka Profil > LOGIN GOOGLE.');
  try { return await verifyToken(auth.slice(7)); } catch { throw fail(401, 'bad_token', 'Sesi login kedaluwarsa. Keluar terus login lagi.'); }
}
export async function toolInfo(req) {
  if (!PROJECT) throw fail(503, 'no_gate', 'Fitur butuh login, tapi FIREBASE_PROJECT_ID belum diset.');
  const user = await authUser(req);
  const [site, doc] = await Promise.all([getSite(), getUserDoc(user)]);
  if (!doc) throw fail(403, 'no_profile', 'Data akun belum ada');
  const limit = toolLimitOf(doc, site); const used = await getCount('t_' + dayKey() + '_' + user.uid);
  return { limit, used, left: limit < 0 ? -1 : Math.max(0, limit - used), off: site.tools?.off || [] , role: doc.role };
}
// dipanggil pas minta tiket fitur: cek akun, fitur nyala, rate limit, jatah. Jatah langsung kepotong 1.
export async function toolGate(req, tool, free = false) {
  if (!PROJECT) throw fail(503, 'no_gate', 'Fitur butuh login, tapi FIREBASE_PROJECT_ID belum diset.');
  const user = await authUser(req);
  const [site, doc] = await Promise.all([getSite(), getUserDoc(user)]);
  if (!doc) throw fail(403, 'no_profile', 'Data akun lu belum kebikin. Keluar terus login lagi.');
  if (doc.blocked) throw fail(403, 'blocked', 'Akun lu diblokir admin.');
  if (site.maintenance && !isOwner(user)) throw fail(503, 'maintenance', 'Web lagi maintenance.');
  if (site.tools?.enabled === false && doc.role !== 'admin') throw fail(403, 'tools_off', 'Halaman Fitur lagi dimatiin admin.');
  if ((site.tools?.off || []).includes(tool) && doc.role !== 'admin') throw fail(403, 'tool_off', 'Fitur ini lagi dimatiin admin.');
  if (doc.role !== 'admin') {
    const r = await hit((free ? 'tf_' : 'tm_') + user.uid, free ? 20 : 10);
    if (!r.ok) throw fail(429, 'rate_limit', `Pelan-pelan Boss, maksimal ${free ? 20 : 10} per menit (${r.wait} detik lagi).`);
  }
  const limit = toolLimitOf(doc, site); const key = 't_' + dayKey() + '_' + user.uid; const used = await getCount(key);
  if (free) return { user, limit, used, left: limit < 0 ? -1 : Math.max(0, limit - used), free: true };
  if (limit >= 0 && used >= limit) throw fail(429, 'tool_limit', limit === 0 ? 'Fitur ini khusus Premium. Upgrade di Profil.' : `Jatah fitur ${limit}x hari ini habis. Upgrade Premium biar dapet lebih banyak, atau tunggu reset 00:00 WITA.`);
  await setCount(key, used + 1);
  return { user, limit, used: used + 1, left: limit < 0 ? -1 : Math.max(0, limit - used - 1) };
}

// admin / owner aja (upload musik, dll)
export async function staffOnly(req) {
  if (!PROJECT) throw fail(503, 'no_gate', 'FIREBASE_PROJECT_ID belum diset.');
  const user = await authUser(req);
  if (isOwner(user)) return user;
  const doc = await getUserDoc(user);
  if (doc?.role !== 'admin' || doc.blocked) throw fail(403, 'not_admin', 'Cuma admin yang boleh.');
  return user;
}

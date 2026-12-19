/* =====================================================================
 *  YUMI. · admin.js  (cuma jalan di admin.html)
 *  Semua baca/tulis di sini dicek ulang sama Firestore Rules. Jadi walau ada
 *  orang ngubah file ini lewat DevTools, Firestore tetap nolak kalau dia bukan admin.
 * ===================================================================== */
import { ready, getFb, enabled, isAdminEmail, mergeSite, DEFAULT_SITE, roleName, dailyLimitOf } from './firebase.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const fmtDate = ts => { const d = ts?.toDate ? ts.toDate() : (ts ? new Date(ts) : null); return d ? d.toLocaleString('id-ID', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '–'; };
const fmtTime = ts => { const d = ts?.toDate ? ts.toDate() : null; return d ? d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + '<br>' + d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }) : '–'; };

const PLATS = [
  ['tiktok', 'TikTok', '#111111'], ['youtube', 'YouTube', '#FF3B3B'], ['instagram', 'Instagram', '#FF7AB6'],
  ['facebook', 'Facebook', '#7AA7FF'], ['twitter', 'X / Twitter', '#E9E9E9'], ['threads', 'Threads', '#C9C0AA'],
  ['pinterest', 'Pinterest', '#FF4B3E'], ['capcut', 'CapCut', '#FFFFFF'], ['spotify', 'Spotify', '#3DDC84'],
  ['soundcloud', 'SoundCloud', '#FF9A3C'], ['mediafire', 'MediaFire', '#9EC9FF'], ['gdrive', 'Google Drive', '#FFD400'],
  ['other', 'Link lainnya', '#EADFC2'],
];
const platName = k => (PLATS.find(p => p[0] === k) || [k, k])[1];

/* ---------------- toast & konfirmasi ---------------- */
function toast(msg, type = '', ms = 2800) {
  const el = document.createElement('div'); el.className = 'toast ' + type; el.textContent = msg; $('#toasts').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, ms);
}
function confirmBox(title, msg, okLabel = 'YAKIN', okCls = 'btn-red') {
  return new Promise(res => {
    $('#modalTitle').textContent = title; $('#modalMsg').textContent = msg; $('#modalIcon').textContent = '!';
    const box = $('#modalActions'); box.innerHTML = '';
    [['BATAL', 'btn-paper', false], [okLabel, okCls, true]].forEach(([l, c, v]) => {
      const b = document.createElement('button'); b.className = 'btn btn-sm ' + c; b.textContent = l;
      b.onclick = () => { $('#modal').hidden = true; res(v); }; box.appendChild(b);
    });
    $('#modal').hidden = false; box.firstChild.focus();
  });
}
function lock(title, msg, showBack = true) { $('#lockTitle').textContent = title; $('#lockMsg').textContent = msg; $('#lockBack').classList.toggle('hidden', !showBack); $('#lockScreen').hidden = false; $('#adminApp').hidden = true; }

/* ---------------- penjaga pintu ---------------- */
let fb, f, db, me, SITE = mergeSite({});
// Akses admin (yang bukan owner). Diatur owner di SETTING > AKSES ADMIN, disimpan di settings/perms.
const PERM_LIST = [
  ['role', 'Ganti role user', 'Termasuk ngasih role Premium / role custom. Ngangkat admin tetap cuma owner.'],
  ['limit', 'Atur limit user', 'Ngubah limit harian per orang.'],
  ['block', 'Blokir / buka blokir', ''],
  ['delete', 'Hapus user', ''],
  ['logs', 'Lihat log download', 'Termasuk ringkasan di Dashboard.'],
  ['settings', 'Ubah setting web', 'Nama web, pengumuman, platform, role, musik, premium, kontak.'],
];
const DEFAULT_PERMS = { role: true, limit: true, block: true, delete: false, logs: true, settings: false };
let PERMS = { ...DEFAULT_PERMS }, OWNER = false;
const TOOL_NAMES = { brat: 'Brat', bratvid: 'Brat Video', smeme: 'Stiker Meme', qc: 'Quote Chat', stickers: 'Cari Stiker Pack', chat: 'AI Chat', summarize: 'Ringkas Teks', humanize: 'Parafrase', text2img: 'Teks ke Gambar', removebg: 'Hapus Background', ocr: 'Ambil Teks dari Foto', qrcode: 'Bikin QR', ssweb: 'Screenshot Web' };
let DEV_PHOTO = '';
async function shrinkImage(file, size = 256) {
  const img = await createImageBitmap(file); const c = document.createElement('canvas'); c.width = c.height = size;
  const s = Math.min(img.width, img.height); c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
  return c.toDataURL('image/jpeg', 0.82);
}
const can = (k) => OWNER || PERMS[k] === true;
const ROLE_RE = /^[a-z0-9_-]{1,20}$/;
const roleList = () => ['user', ...(OWNER ? ['admin'] : []), ...Object.keys(SITE.roles || {}).filter(r => !['user', 'admin', 'owner'].includes(r))];
const limitText = (n) => (n < 0 ? 'UNLI' : n + '/hari');
async function guard() {
  if (!enabled) return lock('Firebase belum diisi.', 'Isi FIREBASE_CONFIG di firebase.js dulu, baru Admin Panel bisa dipakai.'), false;
  const A = await ready;
  fb = getFb(); f = fb.f; db = fb.db;
  if (!A.user) { location.replace('index.html?needlogin=1'); return false; }
  // Role dicek LANGSUNG dari Firestore, bukan dari localStorage / tampilan
  let snap;
  try { snap = await f.getDoc(f.doc(db, 'users', A.user.uid)); } catch (e) { console.warn(e); }
  if (!snap?.exists() || snap.data().role !== 'admin') { location.replace('index.html?denied=1'); return false; }
  me = { uid: A.user.uid, ...snap.data() };
  OWNER = isAdminEmail(me.email);
  try { const pp = await f.getDoc(f.doc(db, 'settings', 'perms')); if (pp.exists()) PERMS = { ...DEFAULT_PERMS, ...pp.data() }; } catch {}
  SITE = mergeSite(A.site || {});
  try { const ps = await f.getDoc(f.doc(db, 'settings', 'site')); if (ps.exists()) SITE = mergeSite(ps.data()); } catch {}
  if (SITE.maintenance && !OWNER) { lock('Lagi maintenance.', 'Selama maintenance cuma owner yang bisa buka Admin Panel.'); return false; }
  $('#whoami').textContent = (OWNER ? '// OWNER · ' : '// ADMIN · ') + me.email;
  if (!can('logs')) $('[data-tab="logs"]').classList.add('hidden');
  if (!can('settings') && !OWNER) $('[data-tab="settings"]').classList.add('hidden');
  $('#permCard').classList.toggle('hidden', !OWNER);
  if (!can('settings')) $$('#siteForm .card:not(#permCard)').forEach(c => c.classList.add('hidden'));
  $('#saveSite').classList.toggle('hidden', !can('settings'));
  $('#lockScreen').hidden = true; $('#adminApp').hidden = false;
  return true;
}

/* ---------------- DASHBOARD ---------------- */
async function loadDash() {
  const count = async q => { try { return (await f.getCountFromServer(q)).data().count; } catch (e) { console.warn(e); return '?'; } };
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const logs = f.collection(db, 'logs'), users = f.collection(db, 'users');
  const [u, t, all, bl, ad] = await Promise.all([
    count(users),
    count(f.query(logs, f.where('createdAt', '>=', f.Timestamp.fromDate(start)))),
    count(logs),
    count(f.query(users, f.where('blocked', '==', true))),
    count(f.query(users, f.where('role', '==', 'admin'))),
  ]);
  $('#stUsers').textContent = u; $('#stToday').textContent = t; $('#stAll').textContent = all;
  $('#stBlocked').textContent = bl + ' DIBLOKIR'; $('#stAdmins').textContent = ad + ' ADMIN';
  if (!can('logs')) { $('#recentLogs').innerHTML = '<p class="hint">Owner gak ngasih akses log ke admin.</p>'; return; }
  try {
    const s = await f.getDocs(f.query(logs, f.orderBy('createdAt', 'desc'), f.limit(5)));
    $('#recentLogs').innerHTML = s.empty ? '<p class="hint">Belum ada download.</p>' : s.docs.map(d => logRow(d.data())).join('');
  } catch (e) { $('#recentLogs').innerHTML = '<p class="hint">Gagal muat log: ' + esc(e.code || e.message) + '</p>'; }
}

/* ---------------- USER ---------------- */
let USERS = [], userFilter = 'all';
async function loadUsers() {
  $('#userList').innerHTML = '<p class="hint">Memuat user…</p>';
  try {
    const s = await f.getDocs(f.query(f.collection(db, 'users'), f.orderBy('createdAt', 'desc'), f.limit(1000)));
    USERS = s.docs.map(d => ({ uid: d.id, ...d.data() }));
    buildShare(); renderUsers();
  } catch (e) { $('#userList').innerHTML = '<p class="hint">Gagal muat user: ' + esc(e.code || e.message) + '</p>'; }
}
function renderUsers() {
  const q = $('#userSearch').value.trim().toLowerCase();
  const list = USERS.filter(u =>
    (!q || (u.email || '').toLowerCase().includes(q) || (u.displayName || '').toLowerCase().includes(q)) &&
    (userFilter === 'all' || (userFilter === 'blocked' ? u.blocked : u.role === userFilter)));
  $('#userCount').textContent = `${list.length} dari ${USERS.length} user`;
  $('#userList').innerHTML = list.length ? list.map(userRow).join('') : '<p class="hint">Gak ada user yang cocok.</p>';
}
// hitung berapa akun per perangkat / per IP (buat deteksi multi-akun)
let SHARE = { dev: {}, ip: {} };
function buildShare() {
  SHARE = { dev: {}, ip: {} };
  USERS.forEach(u => { (u.deviceIds || []).forEach(d => (SHARE.dev[d] ||= new Set()).add(u.uid)); if (u.lastIp) (SHARE.ip[u.lastIp] ||= new Set()).add(u.uid); });
}
const devMates = (u) => { const s = new Set(); (u.deviceIds || []).forEach(d => SHARE.dev[d]?.forEach(x => s.add(x))); return s.size; };
const ipMates = (u) => (u.lastIp ? SHARE.ip[u.lastIp]?.size || 1 : 0);

function userRow(u) {
  const self = u.uid === me.uid, main = isAdminEmail(u.email), r = main ? 'owner' : (u.role || 'user');
  const ava = u.photoURL ? `style="background-image:url('${esc(u.photoURL)}')"` : '';
  const lockNote = self ? 'INI AKUN LU' : '';
  const dm = devMates(u), im = ipMates(u);
  const eff = dailyLimitOf(u, SITE);
  const opts = roleList().map(x => `<option value="${esc(x)}" ${x === r ? 'selected' : ''}>${esc(roleName(x, SITE))}</option>`).join('');
  return `<div class="adm-row ${u.blocked ? 'blocked' : ''}" data-uid="${esc(u.uid)}">
    <div class="adm-top"><div class="adm-ava" ${ava}>${u.photoURL ? '' : esc((u.displayName || u.email || '?')[0].toUpperCase())}</div>
      <div class="adm-who"><b>${esc(u.displayName || 'Tanpa nama')}${u.username ? ' · @' + esc(u.username) : ''}</b><span>${esc(u.email)}</span></div></div>
    <div class="adm-tags"><span class="chip ${r !== 'user' ? 'role-admin' : ''}">${esc(roleName(r, SITE))}</span>${u.blocked ? '<span class="chip is-blocked">DIBLOKIR</span>' : ''}<span class="chip">LIMIT ${limitText(eff)}${Number.isInteger(u.dailyLimit) ? ' · KHUSUS' : ''}</span>
      ${dm > 1 ? `<button class="chip is-warn" data-act="mates" data-kind="dev">${dm} AKUN 1 HP</button>` : ''}${im > 1 ? `<button class="chip is-warn" data-act="mates" data-kind="ip">${im} AKUN 1 IP</button>` : ''}
      <span class="chip">DAFTAR ${esc(fmtDate(u.createdAt))}</span>${lockNote ? `<span class="chip">${lockNote}</span>` : ''}</div>
    ${self || main || (!OWNER && r === 'admin') ? '' : `<div class="adm-edit">
      ${can('role') ? `<label><b>Role</b><select data-act="role">${opts}</select></label>` : ''}
      ${can('limit') ? `<label><b>Limit/hari</b><input data-limit type="number" min="-1" max="100000" inputmode="numeric" placeholder="ikut role" value="${Number.isInteger(u.dailyLimit) ? u.dailyLimit : ''}" /></label>
      <button class="btn btn-sm btn-paper" data-act="limit">SIMPAN LIMIT</button>` : ''}</div>
    <div class="adm-actions">
      ${can('block') ? `<button class="btn btn-sm ${u.blocked ? 'btn-green' : 'btn-yellow'}" data-act="block">${u.blocked ? 'BUKA BLOKIR' : 'BLOKIR'}</button>` : ''}
      ${can('delete') ? `<button class="btn btn-sm btn-red" data-act="delete">HAPUS</button>` : ''}</div>`}
  </div>`;
}
async function onUserAction(e) {
  const b = e.target.closest('[data-act]'); if (!b) return;
  if (b.tagName === 'SELECT' && e.type !== 'change') return;
  const uid = b.closest('[data-uid]').dataset.uid; const u = USERS.find(x => x.uid === uid); if (!u) return;
  const ref = f.doc(db, 'users', uid);
  try {
    if (b.dataset.act === 'role') {
      const to = b.value; const from = u.role || 'user';
      if (to === from) return;
      if (!ROLE_RE.test(to)) return toast('Nama role gak valid', 'err');
      if (!await confirmBox('Yakin?', `Ganti role ${u.email} dari ${roleName(from, SITE)} jadi ${roleName(to, SITE)}?${to === 'admin' ? ' Dia bakal bisa buka Admin Panel & ngatur semua user.' : ''}`, 'YAKIN, GANTI')) { b.value = from; return; }
      await f.updateDoc(ref, { role: to }); u.role = to; toast('Role diganti jadi ' + roleName(to, SITE), 'ok');
    }
    if (b.dataset.act === 'limit') {
      const raw = b.closest('.adm-row').querySelector('[data-limit]').value.trim();
      const val = raw === '' ? null : parseInt(raw, 10);
      if (val !== null && (!Number.isInteger(val) || val < -1 || val > 100000)) return toast('Limit harus angka -1 sampai 100000', 'err');
      const desc = val === null ? 'ikut role' : val < 0 ? 'UNLI' : val + ' download/hari';
      if (!await confirmBox('Yakin?', `Set limit ${u.email} jadi ${desc}?`, 'YAKIN, SIMPAN', 'btn-yellow')) return;
      await f.updateDoc(ref, { dailyLimit: val }); u.dailyLimit = val; toast('Limit disimpan', 'ok');
    }
    if (b.dataset.act === 'mates') {
      const set = new Set(); if (b.dataset.kind === 'dev') (u.deviceIds || []).forEach(d => SHARE.dev[d]?.forEach(x => set.add(x))); else SHARE.ip[u.lastIp]?.forEach(x => set.add(x));
      const list = USERS.filter(x => set.has(x.uid)).map(x => '• ' + (x.displayName || '-') + ' (' + x.email + ')').join('\n');
      $('#modalTitle').textContent = set.size + (b.dataset.kind === 'dev' ? ' akun di 1 HP' : ' akun dari 1 IP'); $('#modalMsg').textContent = list; $('#modalIcon').textContent = '#';
      const box = $('#modalActions'); box.innerHTML = '<button class="btn btn-sm btn-paper">TUTUP</button>'; box.firstChild.onclick = () => ($('#modal').hidden = true); $('#modal').hidden = false; return;
    }
    if (b.dataset.act === 'block') {
      const to = !u.blocked;
      if (!await confirmBox('Yakin?', to ? `Blokir ${u.email}? Dia gak bisa download lagi sampai lu buka blokirnya.` : `Buka blokir ${u.email}?`, to ? 'YAKIN, BLOKIR' : 'YAKIN, BUKA', to ? 'btn-red' : 'btn-green')) return;
      await f.updateDoc(ref, { blocked: to }); u.blocked = to; toast(to ? 'User diblokir' : 'Blokir dibuka', 'ok');
    }
    if (b.dataset.act === 'delete') {
      if (!await confirmBox('Yakin?', `Hapus data ${u.email} dari database? Kalau dia login lagi, akunnya kebikin ulang sebagai user biasa. Mau ngelarang permanen? Pakai BLOKIR aja.`, 'YAKIN, HAPUS')) return;
      await f.deleteDoc(ref); USERS = USERS.filter(x => x.uid !== uid); toast('Data user dihapus', 'ok');
    }
    renderUsers();
  } catch (err) { toast('Ditolak: ' + (err.code || err.message), 'err', 4000); }
}

/* ---------------- MULTI-AKUN ---------------- */
async function loadMulti() {
  if (!USERS.length) { await loadUsers(); }
  const byUid = Object.fromEntries(USERS.map(u => [u.uid, u]));
  const groups = [];
  Object.entries(SHARE.dev).forEach(([d, set]) => set.size > 1 && groups.push({ kind: 'HP', key: d.slice(0, 8), uids: [...set] }));
  Object.entries(SHARE.ip).forEach(([ip, set]) => set.size > 1 && groups.push({ kind: 'IP', key: ip, uids: [...set] }));
  groups.sort((a, b) => b.uids.length - a.uids.length);
  const perUser = USERS.map(u => ({ u, n: Math.max(devMates(u), 1) })).filter(x => x.n > 1).length;
  $('#multiCount').textContent = `${groups.length} grup · ${perUser} user kedeteksi pakai lebih dari 1 akun`;
  $('#multiList').innerHTML = groups.length ? groups.map(g => `<div class="adm-row"><div class="adm-tags"><span class="chip is-warn">${g.uids.length} AKUN</span><span class="chip">${g.kind} ${esc(g.key)}</span></div>
    ${g.uids.map(id => byUid[id]).filter(Boolean).map(u => `<div class="adm-who"><b>${esc(u.displayName || 'Tanpa nama')}${u.username ? ' · @' + esc(u.username) : ''}</b><span>${esc(u.email)} · ${esc(roleName(isAdminEmail(u.email) ? 'owner' : u.role, SITE))}${u.blocked ? ' · DIBLOKIR' : ''}</span></div>`).join('')}</div>`).join('')
    : '<p class="hint">Belum ada yang kedeteksi pakai banyak akun.</p>';
}

/* ---------------- LOG ---------------- */
let LOGS = [], lastLog = null;
function logRow(l) {
  const src = /^https?:\/\//i.test(l.url || '') ? `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.url)}</a>` : esc(l.url || '');
  return `<div class="adm-row adm-log"><div class="adm-time">${fmtTime(l.createdAt)}</div>
    <div class="adm-who"><b>${esc(l.title || 'Tanpa judul')}</b><span>${esc(l.email || l.uid)}</span>
    <div class="adm-tags" style="margin:6px 0"><span class="chip">${esc(platName(l.platform))}</span>${l.provider ? `<span class="chip">${esc(l.provider)}</span>` : ''}</div>${src}</div></div>`;
}
async function loadLogs(reset = false) {
  if (reset) { LOGS = []; lastLog = null; $('#logList').innerHTML = '<p class="hint">Memuat log…</p>'; }
  try {
    const parts = [f.collection(db, 'logs'), f.orderBy('createdAt', 'desc')];
    if (lastLog) parts.push(f.startAfter(lastLog));
    parts.push(f.limit(50));
    const s = await f.getDocs(f.query(...parts));
    if (s.docs.length) lastLog = s.docs[s.docs.length - 1];
    LOGS.push(...s.docs.map(d => d.data()));
    $('#moreLogs').classList.toggle('hidden', s.docs.length < 50);
    renderLogs();
  } catch (e) { $('#logList').innerHTML = '<p class="hint">Gagal muat log: ' + esc(e.code || e.message) + '</p>'; }
}
function renderLogs() {
  const q = $('#logSearch').value.trim().toLowerCase();
  const list = LOGS.filter(l => !q || [l.email, l.title, l.platform, l.url].some(x => String(x || '').toLowerCase().includes(q)));
  $('#logCount').textContent = `${list.length} log tampil · ${LOGS.length} kemuat`;
  $('#logList').innerHTML = list.length ? list.map(logRow).join('') : '<p class="hint">Belum ada log.</p>';
}

/* ---------------- SETTING ---------------- */
const sw = (el, on) => el.setAttribute('aria-checked', String(!!on));
const isOn = el => el.getAttribute('aria-checked') === 'true';
async function loadSettings() {
  $('#platSwitches').innerHTML = PLATS.map(([k, n, c]) => `<div class="plat-switch" style="--pc:${c}"><div class="setting"><div><b>${n}</b><span>${k === 'other' ? 'Link dari web yang gak ada di daftar' : 'Izinin download dari ' + n}</span></div><button type="button" class="switch" data-plat="${k}" role="switch" aria-checked="true"><i></i></button></div></div>`).join('');
  let d = {};
  try {
    const s = await f.getDoc(f.doc(db, 'settings', 'site'));          // versi lengkap, cuma admin yang bisa baca
    if (s.exists()) d = s.data();
    else { const p = await f.getDoc(f.doc(db, 'public', 'site')); if (p.exists()) d = p.data(); }
  } catch (e) { toast('Gagal muat setting: ' + (e.code || e.message), 'err'); }
  const st = mergeSite(d);
  $('#sSiteName').value = st.siteName; $('#sAnnounce').value = st.announcement || ''; $('#sTone').value = st.announcementTone || 'yellow';
  sw($('#sRequireLogin'), st.requireLogin); sw($('#sMaintenance'), st.maintenance); $('#sRate').value = st.rateLimitPerMin;
  $$('[data-plat]').forEach(b => sw(b, st.platforms[b.dataset.plat] !== false));
  $('#sDefLimit').value = st.defaultDailyLimit ?? 20;
  ROLES = JSON.parse(JSON.stringify(st.roles || {})); renderRoles();
  $('#sMusicUrl').value = st.music?.url || ''; $('#sMusicTitle').value = st.music?.title || ''; sw($('#sMusicAuto'), st.music?.autoplay); $('#sMusicVol').value = Math.round((st.music?.volume ?? 0.5) * 100);
  $('#sDevTiktok').value = st.dev?.tiktok || ''; $('#sDevWa').value = st.dev?.whatsapp || '';
  $('#sDevName').value = st.dev?.name || ''; DEV_PHOTO = st.dev?.photo || '';
  $('#sDevPhoto').value = DEV_PHOTO.startsWith('https://') ? DEV_PHOTO : ''; $('#sDevPhotoPrev').src = DEV_PHOTO || 'icons/avatar.jpg';
  const tl = st.tools || {}; sw($('#sToolsOn'), tl.enabled !== false); $('#sToolsFree').value = Number.isFinite(Number(tl.freeLimit)) && tl.freeLimit !== '' && tl.freeLimit != null ? tl.freeLimit : 5;
  $('#toolSwitches').innerHTML = Object.entries(TOOL_NAMES).map(([id, n]) => `<div class="setting"><div><b>${esc(n)}</b></div><button type="button" class="switch" data-toolsw="${id}" role="switch" aria-checked="${(tl.off || []).includes(id) ? 'false' : 'true'}"><i></i></button></div>`).join('');
  const pr = st.premium || {}; sw($('#sPremOn'), pr.enabled !== false); $('#sPremPrice').value = pr.price || ''; $('#sPremPerks').value = (pr.perks || []).join('\n'); $('#sPremRole').innerHTML = Object.keys(st.roles || {}).map(r => `<option value="${esc(r)}" ${r === (pr.role || 'premium') ? 'selected' : ''}>${esc(st.roles[r].name || r)}</option>`).join('') || '<option value="premium">PREMIUM (bikin dulu di ROLE)</option>';
  if (OWNER) $('#permList').innerHTML = PERM_LIST.map(([k, t, d]) => `<div class="setting"><div><b>${esc(t)}</b>${d ? `<span>${esc(d)}</span>` : ''}</div><button type="button" class="switch" data-perm="${k}" role="switch" aria-checked="${PERMS[k] ? 'true' : 'false'}"><i></i></button></div>`).join('');
  SITE = st;
  $('#brandName').textContent = st.siteName;
  $('#siteMeta').textContent = d.updatedAt ? `Terakhir disimpan ${fmtDate(d.updatedAt)} oleh ${d.updatedBy || '?'}` : 'Belum pernah disimpan. Ini setelan default.';
}
// ---- musik upload (disimpen di server, /api/music) ----
const MAPI = ((window.YUMI_CONFIG || {}).apiBase || '').replace(/\/$/, '') + '/api/music';
async function musicInfo() {
  try { const r = await fetch(MAPI, { cache: 'no-store' }); const j = await r.json(); $('#sMusicNow').textContent = j.ok ? `Musik upload sekarang: ${j.name} (${j.size ? (j.size / 1048576).toFixed(1) + ' MB' : '?'})` : 'Belum ada musik upload.'; return j.ok ? j : null; }
  catch { $('#sMusicNow').textContent = 'Gagal ngecek musik upload.'; return null; }
}
async function musicUpload() {
  const f = $('#sMusicFile').files[0]; if (!f) return toast('Pilih file musik dulu', 'err');
  if (!/^audio\//.test(f.type)) return toast('File harus audio', 'err');
  if (f.size > 16 * 1024 * 1024) return toast('Maksimal 16 MB', 'err');
  const tok = await window.YUMI_AUTH.token(); const PART = 4 * 1024 * 1024; const total = Math.ceil(f.size / PART);
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); const btn = $('#sMusicUp'); btn.disabled = true;
  try {
    for (let i = 0; i < total; i++) {
      btn.textContent = `UPLOAD ${i + 1}/${total}…`;
      const q = new URLSearchParams({ part: i, total, id, type: f.type, name: f.name, size: f.size });
      const r = await fetch(MAPI + '?' + q, { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/octet-stream' }, body: f.slice(i * PART, (i + 1) * PART) });
      const j = await r.json(); if (!j.ok) throw new Error(j.message || 'Gagal upload');
    }
    toast('Musik ke-upload. Jangan lupa SIMPAN setelan.', 'ok'); $('#sMusicFile').value = ''; sw($('#sMusicAuto'), true);
    const t = $('#sMusicTitle'); if (!t.value) t.value = f.name.replace(/\.[^.]+$/, '').slice(0, 60);
    musicInfo();
  } catch (e) { toast(e.message, 'err'); }
  btn.disabled = false; btn.textContent = 'UPLOAD';
}
async function musicDelete() {
  if (!confirm('Hapus musik upload?')) return;
  const r = await fetch(MAPI, { method: 'DELETE', headers: { Authorization: 'Bearer ' + (await window.YUMI_AUTH.token()) } }); const j = await r.json();
  toast(j.ok ? 'Musik upload dihapus' : (j.message || 'Gagal'), j.ok ? 'ok' : 'err'); musicInfo();
}

async function saveSettings(e) {
  e.preventDefault();
  const platforms = {}; $$('[data-plat]').forEach(b => (platforms[b.dataset.plat] = isOn(b)));
  const pub = {
    siteName: ($('#sSiteName').value.trim() || DEFAULT_SITE.siteName).slice(0, 24),
    announcement: $('#sAnnounce').value.trim().slice(0, 200),
    announcementTone: $('#sTone').value,
    requireLogin: isOn($('#sRequireLogin')),
    maintenance: isOn($('#sMaintenance')),
    rateLimitPerMin: Math.min(100, Math.max(1, parseInt($('#sRate').value, 10) || 10)),
    platforms,
    defaultDailyLimit: Math.min(100000, Math.max(-1, parseInt($('#sDefLimit').value, 10) || 0)),
    roles: collectRoles(),
    music: { upload: !$('#sMusicNow').textContent.startsWith('Belum'), rev: Date.now(), url: cleanUrl($('#sMusicUrl').value), title: $('#sMusicTitle').value.trim().slice(0, 60), autoplay: isOn($('#sMusicAuto')), volume: Math.min(100, Math.max(0, parseInt($('#sMusicVol').value, 10) || 50)) / 100 },
    rolesSeeded: true,
    premium: { enabled: isOn($('#sPremOn')), price: $('#sPremPrice').value.trim().slice(0, 60), role: $('#sPremRole').value || 'premium', perks: $('#sPremPerks').value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 8).map(x => x.slice(0, 80)) },
    dev: { tiktok: cleanUrl($('#sDevTiktok').value), whatsapp: $('#sDevWa').value.replace(/\D/g, '').slice(0, 15), name: $('#sDevName').value.trim().slice(0, 40), photo: ($('#sDevPhoto').value.trim() ? cleanUrl($('#sDevPhoto').value) : DEV_PHOTO).slice(0, 120000) },
    tools: { enabled: isOn($('#sToolsOn')), freeLimit: Math.max(0, Math.min(1000, parseInt($('#sToolsFree').value, 10) || 0)), off: $$('#toolSwitches [data-toolsw]').filter(b => !isOn(b)).map(b => b.dataset.toolsw) },
  };
  if (pub.roles === null) return;
  if (pub.maintenance && !await confirmBox('Yakin?', 'Mode maintenance bikin semua orang (termasuk admin lain) gak bisa pakai web. Cuma owner yang tetap bisa masuk.', 'YAKIN, NYALAIN')) return;
  const btn = $('#saveSite'); btn.disabled = true; btn.textContent = 'NYIMPEN…';
  try {
    const batch = f.writeBatch(db);
    // settings/site = catatan admin (cuma admin baca). public/site = salinan yang dibaca web & server.
    batch.set(f.doc(db, 'settings', 'site'), { ...pub, updatedAt: f.serverTimestamp(), updatedBy: me.email });
    batch.set(f.doc(db, 'public', 'site'), { ...pub, updatedAt: f.serverTimestamp() });
    await batch.commit();
    toast('Setting disimpan. Web langsung ikut berubah.', 'ok'); loadSettings();
  } catch (err) { toast('Gagal nyimpen: ' + (err.code || err.message), 'err', 4000); }
  btn.disabled = false; btn.textContent = 'SIMPAN SETTING';
}

/* ---------------- AKSES ADMIN (cuma owner) ---------------- */
async function savePerms() {
  if (!OWNER) return;
  const next = {}; $$('#permList [data-perm]').forEach(b => (next[b.dataset.perm] = isOn(b)));
  if (!await confirmBox('Yakin?', 'Atur ulang akses semua admin (selain owner)?', 'YAKIN, SIMPAN', 'btn-yellow')) return;
  try { await f.setDoc(f.doc(db, 'settings', 'perms'), { ...next, updatedAt: f.serverTimestamp() }); PERMS = { ...DEFAULT_PERMS, ...next }; toast('Akses admin disimpan', 'ok'); }
  catch (err) { toast('Gagal: ' + (err.code || err.message), 'err', 4000); }
}

/* ---------------- ROLE CUSTOM ---------------- */
let ROLES = {};
const cleanUrl = (v) => { v = String(v || '').trim(); return /^https?:\/\/\S+$/i.test(v) ? v.slice(0, 500) : ''; };
function renderRoles() {
  const ids = Object.keys(ROLES);
  $('#roleList').innerHTML = ids.length ? ids.map(id => `<div class="adm-row role-row" data-role="${esc(id)}">
    <div class="adm-tags"><span class="chip role-admin">${esc(ROLES[id].name || id.toUpperCase())}</span><span class="chip">id: ${esc(id)}</span></div>
    <div class="adm-edit"><label><b>Nama</b><input data-f="name" maxlength="20" value="${esc(ROLES[id].name || '')}" /></label>
    <label><b>Limit/hari</b><input data-f="dailyLimit" type="number" min="-1" max="100000" inputmode="numeric" value="${esc(ROLES[id].dailyLimit ?? '')}" placeholder="-1 = unli" /></label>
    <label><b>Fitur/hari</b><input data-f="toolLimit" type="number" min="-1" max="100000" inputmode="numeric" value="${esc(ROLES[id].toolLimit ?? '')}" placeholder="ikut default" /></label>
    <label><b>Maks/menit</b><input data-f="perMin" type="number" min="1" max="1000" inputmode="numeric" value="${esc(ROLES[id].perMin ?? '')}" placeholder="ikut default" /></label>
    <button type="button" class="btn btn-sm btn-red" data-delrole>HAPUS</button></div></div>`).join('') : '<p class="hint">Belum ada role tambahan. Bawaan: OWNER & ADMIN (unli), USER (ikut limit default).</p>';
}
function syncRoles() { $$('#roleList [data-role]').forEach(row => { const r = ROLES[row.dataset.role]; if (!r) return; row.querySelectorAll('[data-f]').forEach(i => (r[i.dataset.f] = i.value.trim())); }); }
function collectRoles() {
  syncRoles(); const out = {};
  for (const [id, r] of Object.entries(ROLES)) {
    const dl = r.dailyLimit === '' || r.dailyLimit == null ? null : parseInt(r.dailyLimit, 10);
    const pm = r.perMin === '' || r.perMin == null ? null : parseInt(r.perMin, 10);
    const tl = r.toolLimit === '' || r.toolLimit == null ? null : parseInt(r.toolLimit, 10);
    if (dl !== null && (isNaN(dl) || dl < -1)) { toast(`Limit role ${id} gak valid`, 'err'); return null; }
    out[id] = { name: String(r.name || id).trim().slice(0, 20).toUpperCase() || id.toUpperCase(), dailyLimit: dl === null ? 20 : dl, ...(pm && pm > 0 ? { perMin: Math.min(1000, pm) } : {}), ...(tl !== null && !isNaN(tl) && tl >= -1 ? { toolLimit: tl } : {}) };
  }
  return out;
}
async function addRole() {
  syncRoles();
  const id = $('#newRoleId').value.trim().toLowerCase();
  if (!ROLE_RE.test(id)) return toast('ID role: huruf kecil/angka/-/_ maks 20', 'err');
  if (['owner', 'admin', 'user'].includes(id) || ROLES[id]) return toast('Role itu udah ada', 'err');
  ROLES[id] = { name: id.toUpperCase(), dailyLimit: '50', perMin: '', toolLimit: '30' }; $('#newRoleId').value = ''; renderRoles();
  toast('Role ditambah. Jangan lupa SIMPAN SETTING.', 'ok', 3500);
}
async function onRoleClick(e) {
  const d = e.target.closest('[data-delrole]'); if (!d) return;
  const id = d.closest('[data-role]').dataset.role; syncRoles();
  const used = USERS.filter(u => u.role === id).length;
  if (!await confirmBox('Yakin?', `Hapus role ${id}?${used ? ` ${used} user masih pakai role ini, mereka bakal ikut limit default sampai lu ganti role-nya.` : ''} Klik SIMPAN SETTING abis ini.`, 'YAKIN, HAPUS')) return;
  delete ROLES[id]; renderRoles();
}

/* ---------------- INIT ---------------- */
const loaded = {};
function openTab(t) {
  $$('.admin-tabs .tab-pill').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  $$('.admin-tab').forEach(s => s.classList.toggle('hidden', s.id !== 'tab-' + t));
  if (!loaded[t]) { loaded[t] = true; ({ dash: loadDash, users: loadUsers, multi: loadMulti, logs: () => loadLogs(true), settings: loadSettings })[t](); }
  history.replaceState(null, '', '#' + t);
}

(async () => {
  $('#sMusicUp').onclick = musicUpload; $('#sMusicDel').onclick = musicDelete; musicInfo();
  $('#logoutBtn').onclick = async () => { await window.YUMI_AUTH.logout(); location.replace('index.html'); };
  if (!await guard()) return;
  $$('.admin-tabs .tab-pill').forEach(b => (b.onclick = () => openTab(b.dataset.tab)));
  $('#refreshDash').onclick = loadDash;
  $('#userSearch').oninput = renderUsers;
  $('#userFilter').onclick = e => { const c = e.target.closest('[data-f]'); if (!c) return; userFilter = c.dataset.f; $$('#userFilter .chip').forEach(x => x.classList.toggle('active', x === c)); renderUsers(); };
  $('#userList').onclick = onUserAction; $('#userList').onchange = onUserAction;
  $('#addRoleBtn').onclick = addRole; $('#roleList').onclick = onRoleClick; $('#refreshMulti').onclick = async () => { await loadUsers(); loadMulti(); };
  $('#logSearch').oninput = renderLogs;
  $('#moreLogs').onclick = () => loadLogs(false);
  $('#sDevPhotoFile').onchange = async e => { const fl = e.target.files[0]; if (!fl) return; try { DEV_PHOTO = await shrinkImage(fl); $('#sDevPhoto').value = ''; $('#sDevPhotoPrev').src = DEV_PHOTO; toast('Foto siap. Klik SIMPAN SETTING.', 'ok'); } catch { toast('Foto gak kebaca', 'err'); } };
  $('#sDevPhotoReset').onclick = () => { DEV_PHOTO = ''; $('#sDevPhoto').value = ''; $('#sDevPhotoPrev').src = 'icons/avatar.jpg'; };
  $('#siteForm').onsubmit = saveSettings; $('#savePerms').onclick = savePerms;
  $('#tab-settings').addEventListener('click', e => { const s = e.target.closest('.switch'); if (s) sw(s, !isOn(s)); });
  // kalau user dilogout dari tab lain, tendang keluar
  window.addEventListener('yumi:logout', () => location.replace('index.html'));
  openTab((location.hash.slice(1) in { dash: 1, users: 1, multi: 1, logs: 1, settings: 1 }) ? location.hash.slice(1) : 'dash');
})();

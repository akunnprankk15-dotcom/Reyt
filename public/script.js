/* =====================================================================
 *  YUMI. v2.2 · script.js
 *  Frontend downloader. Ngobrol sama backend /api/resolve & /api/download.
 *  Riwayat, koin, & setelan tampilan disimpan di localStorage.
 *  Role, blokir, & setelan web dari admin dibaca dari Firestore (lewat firebase.js).
 * ===================================================================== */
(() => {
'use strict';

const C = window.YUMI_CONFIG || {};
const E = Object.assign({ enabled: true, dailyLimit: 10, vipDailyLimit: 100, startingCoins: 10, checkinCoins: 3, costPerDownload: 1 }, C.economy || {});
const API = (C.apiBase || '').replace(/\/$/, '');
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

/* ------------------------------ STORAGE ------------------------------ */
const store = {
  get(k, d) { try { const v = localStorage.getItem('yumi_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('yumi_' + k, JSON.stringify(v)); } catch (e) { toast('Penyimpanan HP penuh. Hapus sebagian riwayat.', 'err'); } },
};
// migrasi dari v1 (key lama tanpa JSON)
(function migrate() {
  if (store.get('v2', false)) return;
  try {
    const old = JSON.parse(localStorage.getItem('yumi_history') || '[]');
    if (Array.isArray(old)) store.set('history', old.map(h => ({ id: h.id || uid(), title: h.title, platform: (h.platform || 'other').toLowerCase(), source: h.url, date: Date.now(), label: h.size || '' })));
    const name = localStorage.getItem('yumi_name'); if (name && !name.startsWith('"')) store.set('name', name);
    ['total', 'coins'].forEach(k => { const v = localStorage.getItem('yumi_' + k); if (v && !isNaN(v)) store.set(k, Number(v)); });
  } catch {}
  store.set('v2', true);
})();

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
const todayKey = () => new Date().toISOString().slice(0, 10);

const S = {
  name: store.get('name', 'Boss'),
  photo: store.get('photo', ''),
  history: store.get('history', []),
  favs: new Set(store.get('favs', [])),
  total: store.get('total', 0),
  day: store.get('day', { key: todayKey(), count: 0 }),
  coins: store.get('coins', E.startingCoins),
  lastCheckin: store.get('lastCheckin', ''),
  vip: store.get('vip', false),
  settings: Object.assign({ dark: false, auto: true, sound: false, quality: 'best' }, store.get('settings', {})),
  user: null,
  current: null,
  histTab: 'all', histPlat: 'all', histQuery: '',
  api: 'unknown',
  deferredInstall: null,
};
if (S.day.key !== todayKey()) { S.day = { key: todayKey(), count: 0 }; store.set('day', S.day); }

/* ------------------------------ PLATFORMS ------------------------------ */
const P = {
  tiktok:     { name: 'TikTok',      re: /tiktok\.com|vt\.tiktok|vm\.tiktok/i, color: '#111111', dark: true,  what: 'Video tanpa WM, HD, foto slide, MP3', ex: 'https://vt.tiktok.com/ZSxxxx/' },
  youtube:    { name: 'YouTube',     re: /youtube\.com|youtu\.be/i,          color: '#FF3B3B', what: 'Video 360p, Shorts, audio (kadang diblok YouTube)', ex: 'https://youtu.be/xxxxxxxxxxx' },
  instagram:  { name: 'Instagram',   re: /instagram\.com|instagr\.am/i,      color: '#FF7AB6', what: 'Reels, video & foto postingan', ex: 'https://www.instagram.com/reel/xxxx/' },
  facebook:   { name: 'Facebook',    re: /facebook\.com|fb\.watch|fb\.com/i, color: '#7AA7FF', what: 'Video HD & SD, Reels', ex: 'https://fb.watch/xxxx/' },
  twitter:    { name: 'X / Twitter', re: /(^|\/\/|\.)(twitter|x)\.com/i,     color: '#E9E9E9', what: 'Video dari postingan', ex: 'https://x.com/user/status/123' },
  threads:    { name: 'Threads',     re: /threads\.(net|com)/i,              color: '#C9C0AA', what: 'Foto & video postingan', ex: 'https://www.threads.net/@user/post/xxx' },
  pinterest:  { name: 'Pinterest',   re: /pinterest\.|pin\.it/i,             color: '#FF4B3E', what: 'Gambar original & video pin', ex: 'https://pin.it/xxxx' },
  capcut:     { name: 'CapCut',      re: /capcut\.com/i,                     color: '#FFFFFF', what: 'Video dari template', ex: 'https://www.capcut.com/t/xxxx' },
  spotify:    { name: 'Spotify',     re: /spotify\.com/i,                    color: '#3DDC84', what: 'Lagu MP3 + cover', ex: 'https://open.spotify.com/track/xxxx' },
  soundcloud: { name: 'SoundCloud',  re: /soundcloud\.com/i,                 color: '#FF9A3C', what: 'Lagu & podcast', ex: 'https://soundcloud.com/artis/lagu' },
  mediafire:  { name: 'MediaFire',   re: /mediafire\.com/i,                  color: '#9EC9FF', what: 'File publik format apa aja', ex: 'https://www.mediafire.com/file/xxxx' },
  gdrive:     { name: 'Google Drive',re: /drive\.google\.com|docs\.google\.com/i, color: '#FFD400', what: 'File publik', ex: 'https://drive.google.com/file/d/xxxx' },
  terabox:    { name: 'Terabox',     re: /terabox|1024tera|teraboxapp|terasharelink|4funbox|mirrobox|nephobox/i, color: '#7AA7FF', what: 'File & video dari link share', ex: 'https://terabox.com/s/xxxx' },
  likee:      { name: 'Likee',       re: /likee\.(video|com)|l\.likee/i,     color: '#FF7AB6', what: 'Video tanpa WM', ex: 'https://l.likee.video/v/xxxx' },
  rednote:    { name: 'RedNote',     re: /xiaohongshu\.com|xhslink\.com|rednote/i, color: '#FF4B3E', what: 'Foto & video Xiaohongshu', ex: 'http://xhslink.com/xxxx' },
  douyin:     { name: 'Douyin',      re: /douyin\.com/i,                     color: '#111111', dark: true, what: 'Video TikTok China', ex: 'https://v.douyin.com/xxxx/' },
  sfile:      { name: 'Sfile',       re: /sfile\.(mobi|co)/i,                color: '#3DDC84', what: 'File APK, mod, dll', ex: 'https://sfile.mobi/xxxx' },
  pixeldrain: { name: 'Pixeldrain',  re: /pixeldrain\.(com|net)/i,           color: '#E9E9E9', what: 'File publik', ex: 'https://pixeldrain.com/u/xxxx' },
  krakenfiles:{ name: 'KrakenFiles', re: /krakenfiles\.com/i,                color: '#FF9A3C', what: 'File publik', ex: 'https://krakenfiles.com/view/xxxx/file.html' },
  github:     { name: 'GitHub',      re: /github\.com/i,                     color: '#C9C0AA', what: 'Source code repo (ZIP)', ex: 'https://github.com/user/repo' },
};
const platOf = url => { for (const [k, p] of Object.entries(P)) if (p.re.test(url)) return k; return 'other'; };
const platName = k => (P[k] || {}).name || 'Lainnya';
const extractUrl = t => { const m = String(t || '').match(/https?:\/\/[^\s<>"']+/i); return m ? m[0].replace(/[),.;!?]+$/, '') : null; };

/* ------------------------------ UI HELPERS ------------------------------ */
function toast(msg, type = '', ms = 2800) {
  const el = document.createElement('div'); el.className = 'toast ' + type; el.textContent = msg; $('#toasts').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, ms);
}
function modal(title, msg, { icon = '!', actions = [{ label: 'OKE', cls: 'btn-ink' }] } = {}) {
  return new Promise(res => {
    $('#modalTitle').textContent = title; $('#modalMsg').textContent = msg; $('#modalIcon').textContent = icon;
    const box = $('#modalActions'); box.innerHTML = '';
    actions.forEach((a, i) => { const b = document.createElement('button'); b.className = 'btn btn-sm ' + (a.cls || 'btn-paper'); b.textContent = a.label; b.onclick = () => { $('#modal').hidden = true; res(a.value ?? i); }; box.appendChild(b); });
    $('#modal').hidden = false; box.lastChild?.focus();
  });
}
let actx;
function tick() {
  if (!S.settings.sound) return;
  try { actx ||= new (window.AudioContext || window.webkitAudioContext)(); const o = actx.createOscillator(), g = actx.createGain(); o.type = 'square'; o.frequency.value = 760; g.gain.value = .04; o.connect(g); g.connect(actx.destination); o.start(); g.gain.exponentialRampToValueAtTime(.0001, actx.currentTime + .07); o.stop(actx.currentTime + .08); } catch {}
}
function vibrate(p = 12) { try { navigator.vibrate?.(p); } catch {} }
const fmtBytes = b => { if (!b) return ''; const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (b >= 1024 && i < 3) { b /= 1024; i++; } return b.toFixed(i > 1 ? 1 : 0) + ' ' + u[i]; };
const fmtDate = t => new Date(t).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/* ------------------------------ NAV ------------------------------ */
function go(page, { focus = false } = {}) {
  $$('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + page));
  $$('.dock-btn').forEach(b => b.classList.toggle('active', b.dataset.goto === page && (focus ? b.hasAttribute('data-focus') : !b.hasAttribute('data-focus'))));
  if (page === 'history') renderHistory();
  if (page === 'tools') { const f = $('#toolsFrame'); if (!f.src) f.src = 'tools.html?embed=1'; }
  document.body.classList.toggle('on-tools', page === 'tools');
  scrollTo({ top: 0, behavior: 'smooth' });
  if (focus) setTimeout(() => $('#urlInput').focus(), 250);
  history.replaceState(null, '', page === 'home' ? location.pathname : '#' + page);
}

// halaman FITUR jalan di dalam iframe biar musik gak putus; tombol DOWNLOAD di sana manggil ini
addEventListener('message', e => { if (e.origin !== location.origin) return; const d = e.data || {}; if (d.yuuzi === 'dl' && d.url) { go('home'); processUrl(String(d.url)); } if (d.yuuzi === 'go' && d.page) go(String(d.page)); });

/* ------------------------------ ECONOMY ------------------------------ */
// Kalau login & server aktif, jatah harian diambil dari server (diatur admin). Owner/admin unli.
const unli = () => S.vip || !!S.user?.staff || (S.quota && S.quota.limit < 0);
const limit = () => (S.quota ? (S.quota.limit < 0 ? Infinity : S.quota.limit) : (S.vip ? E.vipDailyLimit : E.dailyLimit));
const left = () => (S.quota ? (S.quota.limit < 0 ? Infinity : Math.max(0, S.quota.limit - S.quota.used)) : Math.max(0, limit() - S.day.count));
function canDownload() {
  if (!E.enabled && !S.quota) return true;
  if (unli() && !S.quota) return true;
  if (left() <= 0) { modal('Limit habis', `Jatah ${limit()} unduhan hari ini udah kepake. Reset jam 00:00.`, { icon: '⏳' }); return false; }
  if (E.enabled && !unli() && S.coins < E.costPerDownload) { modal('Koin habis', `Check-in tiap hari dapet ${E.checkinCoins} koin, atau chat ${C.creator?.name || 'creator'} buat VIP.`, { icon: '¢', actions: [{ label: 'NANTI' }, { label: 'CHECK-IN', cls: 'btn-yellow', value: 'ci' }] }).then(v => v === 'ci' && checkin()); return false; }
  return true;
}
function spend() {
  S.total++; S.day.count++;
  if (E.enabled && !unli()) S.coins = Math.max(0, S.coins - E.costPerDownload);
  store.set('total', S.total); store.set('day', S.day); store.set('coins', S.coins);
  renderStats(); $('#coinPill').classList.remove('bump'); void $('#coinPill').offsetWidth; $('#coinPill').classList.add('bump');
}
function checkin() {
  if (S.lastCheckin === todayKey()) return toast('Udah check-in hari ini. Balik besok.', 'warn');
  S.coins += E.checkinCoins; S.lastCheckin = todayKey(); store.set('coins', S.coins); store.set('lastCheckin', S.lastCheckin);
  renderStats(); vibrate([10, 40, 10]); toast(`+${E.checkinCoins} koin masuk`, 'ok');
}
function renderStats() {
  $('#coinCount').textContent = unli() ? '∞' : S.coins;
  $('#coinPill').hidden = !E.enabled;
  $('#statToday').textContent = S.day.count;
  $('#statTotal').textContent = S.total;
  const lim = E.enabled || S.quota; const lf = left();
  const l = $('#statLeft'); l.textContent = lim && lf !== Infinity ? lf : '∞'; l.classList.toggle('zero', lim && lf === 0);
  const cb = $('#checkinBtn'); const done = S.lastCheckin === todayKey();
  cb.hidden = !E.enabled || unli(); cb.disabled = done; cb.querySelector('span').textContent = done ? 'UDAH CHECK-IN · BALIK BESOK' : `CHECK-IN +${E.checkinCoins} KOIN`;
  const vb = $('#vipBadge'); const rl = S.user && S.user.role !== 'user' ? roleLabel(S.user.role) : (S.vip ? 'VIP' : '');
  vb.textContent = rl; vb.classList.toggle('hidden', !rl);
}

/* ------------------------------ API ------------------------------ */
async function checkApi(show = false) {
  const chip = $('#apiStatus'); const info = $('#serverInfo');
  try {
    const r = await fetch(API + '/api/health', { cache: 'no-store' }); const j = await r.json();
    const p = j.providers || {};
    S.api = p.ytdlp && p.btch ? 'on' : 'partial';
    chip.className = 'status-chip ' + S.api; chip.querySelector('span').textContent = 'SERVER ON';
    info.textContent = `tikwm ✓ · yt-dlp ${p.ytdlp ? '✓' : '✕'}${p.ytdlpCookies ? ' (+cookies)' : ''} · btch ${p.btch ? '✓' : '✕'} · v${j.version}`;
    if (show) toast('Server nyala', 'ok');
  } catch {
    S.api = 'off'; chip.className = 'status-chip off';
    chip.querySelector('span').textContent = C.directTikTokFallback ? 'MODE TIKTOK' : 'SERVER OFF';
    info.textContent = 'Backend gak kejangkau. ' + (C.directTikTokFallback ? 'TikTok tetap jalan langsung dari browser.' : '');
    if (show) toast('Server gak nyambung', 'err');
  }
}

/* ------------------------------ GATE: login, blokir, platform, rate limit ------------------------------ */
// Cek di HP biar cepet ngasih tau. Cek yang beneran tetap dilakuin lagi di server (Netlify Function).
const site = () => (window.YUMI_AUTH && window.YUMI_AUTH.site) || { platforms: {}, rateLimitPerMin: 30 };
const softErr = (msg, extra = {}) => Object.assign(new Error(msg), { soft: true }, extra);
function gate(url) {
  const A = window.YUMI_AUTH || {}; const st = site(); const p = platOf(url);
  if (A.enabled && st.requireLogin && !A.user) { toast('Login Google dulu buat download', 'warn'); setTimeout(() => go('profile'), 400); throw softErr('Download sekarang wajib login. Buka Profil > LOGIN GOOGLE.', { gate: true }); }
  if (A.profile?.blocked) { toast('Akun lu diblokir admin', 'err'); throw softErr('Akun lu diblokir admin, jadi gak bisa download.', { gate: true }); }
  if (st.platforms && st.platforms[p] === false) { toast(`Download ${platName(p)} lagi dimatiin`, 'warn'); throw softErr(`Download ${platName(p)} lagi dimatiin sama admin.`, { gate: true }); }
  const max = Math.max(1, Number(st.rateLimitPerMin) || 30), now = Date.now();
  const hits = store.get('rate', []).filter(t => now - t < 60000);
  if (hits.length >= max) { toast('Terlalu banyak, tunggu bentar', 'warn', 3500); throw softErr(`Maksimal ${max} download per menit. Tunggu ${Math.ceil((60000 - (now - hits[0])) / 1000)} detik lagi.`, { gate: true }); }
  hits.push(now); store.set('rate', hits);
}

async function resolve(url, signal) {
  gate(url);
  if (S.api !== 'off') {
    try {
      const headers = { 'Content-Type': 'application/json' };
      const tok = await window.YUMI_AUTH?.token?.().catch(() => null); if (tok) headers.Authorization = 'Bearer ' + tok;
      const r = await fetch(API + '/api/resolve', { method: 'POST', headers, body: JSON.stringify({ url }), signal });
      const j = await r.json().catch(() => null);
      if (!j) throw new Error('Server ngasih jawaban aneh. Coba lagi.');
      if (r.status === 429) toast(j.code === 'daily_limit' ? 'Jatah hari ini habis' : 'Terlalu banyak, tunggu bentar', 'warn', 3500);
      if (j.code === 'daily_limit' && S.quota) { S.quota.used = S.quota.limit; renderStats(); }
      if (r.status === 403 && j.code === 'blocked') { toast('Akun lu diblokir admin', 'err'); if (window.YUMI_AUTH.profile) window.YUMI_AUTH.profile.blocked = true; }
      if (!j.ok) { const e = new Error(j.message || 'Gagal memproses link.'); e.details = j.details; e.soft = true; e.gate = !!j.code; throw e; }
      if (j.quota) { S.quota = j.quota; S.quotaFresh = true; }
      j.items.forEach(i => { i.href = API + i.download; });
      return j;
    } catch (e) {
      if (e.name === 'AbortError' || e.soft) throw e;
      S.api = 'off'; checkApi();
    }
  }
  // Jalur darurat tanpa server: dimatiin kalau web wajib login, biar aturan admin gak bisa dilewatin.
  if (C.directTikTokFallback && platOf(url) === 'tiktok' && !(window.YUMI_AUTH?.enabled && site().requireLogin)) return resolveTikTokDirect(url, signal);
  throw new Error('Server lagi gak bisa dihubungi. Cuma TikTok yang bisa diproses tanpa server.');
}

// Fallback tanpa backend: tikwm ngizinin CORS
async function resolveTikTokDirect(url, signal) {
  const r = await fetch('https://www.tikwm.com/api/?hd=1&url=' + encodeURIComponent(url), { signal });
  const j = await r.json();
  if (j.code !== 0 || !j.data) throw new Error(j.msg || 'TikTok nolak link ini.');
  const d = j.data, fix = u => (u && u.startsWith('/') ? 'https://www.tikwm.com' + u : u), items = [];
  if (d.images?.length) d.images.forEach((u, i) => items.push({ type: 'image', label: 'Foto ' + (i + 1), quality: 'Slide', ext: 'jpg', url: fix(u) }));
  else {
    if (d.hdplay) items.push({ type: 'video', label: 'Video HD tanpa watermark', quality: 'HD', ext: 'mp4', url: fix(d.hdplay), size: d.hd_size });
    if (d.play) items.push({ type: 'video', label: 'Video tanpa watermark', quality: 'SD', ext: 'mp4', url: fix(d.play), size: d.size });
  }
  if (d.music_info?.play || d.music) items.push({ type: 'audio', label: 'Audio', quality: 'MP3', ext: 'mp3', url: fix(d.music_info?.play || d.music) });
  items.forEach(i => (i.href = i.url));
  return { ok: true, direct: true, platform: 'tiktok', provider: 'tikwm (browser)', source: url, title: d.title, author: d.author?.unique_id ? '@' + d.author.unique_id : null, thumbnail: fix(d.origin_cover || d.cover), duration: d.duration ? `0:${String(d.duration).padStart(2, '0')}` : null, items };
}

/* ------------------------------ FLOW: PROCESS ------------------------------ */
let inflight = null, lastUrl = '';
function setView(v) { ['loader', 'errBox', 'result'].forEach(id => $('#' + id).classList.toggle('hidden', id !== v)); }

async function processUrl(raw) {
  if (inMaintenance()) return;
  const url = extractUrl(raw);
  if (!url) { $('#urlForm').classList.remove('shake'); void $('#urlForm').offsetWidth; $('#urlForm').classList.add('shake'); toast('Itu bukan link. Harus diawali https://', 'err'); vibrate(30); return; }
  $('#urlInput').value = url; onType();
  inflight?.abort(); const ac = new AbortController(); inflight = ac; lastUrl = url;
  setView('loader'); $('#goBtn').disabled = true;
  const t0 = performance.now(); const msgs = ['Nyari file di sumbernya…', 'Ngecek kualitas yang ada…', 'Sumbernya agak lambat, bentar…', 'Masih nyoba jalur lain…'];
  const timer = setInterval(() => { const s = (performance.now() - t0) / 1000; $('#loaderTime').textContent = s.toFixed(1) + 's'; $('#loaderText').textContent = msgs[Math.min(msgs.length - 1, Math.floor(s / 6))]; }, 100);
  try {
    const data = await resolve(url, ac.signal);
    if (ac !== inflight) return;
    S.current = data; renderResult(data); setView('result');
    $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
    vibrate(15);
  } catch (e) {
    if (e.name === 'AbortError') return;
    $('#errText').textContent = e.gate ? e.message : friendlyError(e.message, url);
    const det = e.details?.length; $('#errDetails').classList.toggle('hidden', !det); if (det) $('#errPre').textContent = e.details.join('\n');
    setView('errBox'); vibrate([20, 40, 20]);
  } finally { clearInterval(timer); if (ac === inflight) $('#goBtn').disabled = false; }
}
function friendlyError(msg, url) {
  const p = platOf(url);
  if (/private|login|sign in|cookies/i.test(msg)) return 'Kontennya privat atau minta login. Cuma konten publik yang bisa diambil.';
  if (/semua sumber gagal/i.test(msg) && (p === 'youtube' || p === 'instagram')) return p === 'youtube' ? 'YouTube lagi ngeblok server buat video ini. Coba lagi 1-2 menit, atau buka FITUR > Cari YouTube.' : `${platName(p)} lagi ngeblok server. Coba lagi beberapa menit.`;
  if (/429|kebanyakan/i.test(msg)) return 'Kebanyakan request barusan. Tunggu semenit ya.';
  return msg;
}

function renderResult(d) {
  const p = d.platform || platOf(d.source);
  $('#resTitle').textContent = d.title || 'Tanpa judul';
  const st = $('#resPlatform'); st.textContent = platName(p); st.style.background = P[p]?.color || ''; st.style.color = P[p]?.dark ? '#F4ECD8' : '#111';
  const th = $('#resThumb');
  th.textContent = platName(p).toUpperCase();
  if (d.thumbnail) { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.alt = ''; im.onload = () => { th.textContent = ''; th.appendChild(im); }; im.src = d.thumbnail; }
  const meta = [d.author, d.duration && '⏱ ' + d.duration, d.items.length + ' FILE', d.direct ? 'MODE LANGSUNG' : null].filter(Boolean);
  $('#resMeta').innerHTML = meta.map(m => `<span>${esc(m)}</span>`).join('');

  const imgs = d.items.filter(i => i.type === 'image'); const rest = d.items.filter(i => i.type !== 'image');
  const best = pickBest(d.items, S.settings.quality, 'video');
  let html = rest.map(it => fmtRow(it, it === best)).join('');
  if (imgs.length) {
    html += `<div class="fmt"><div class="fmt-info"><b><span class="fmt-type image">FOTO</span>${imgs.length} gambar</b><span>Tap gambar buat lihat, atau unduh semua</span></div><div class="fmt-btns"><button class="btn btn-yellow btn-sm" data-allimg>UNDUH SEMUA</button></div><i class="fmt-progress"></i></div>`;
    html += `<div class="img-grid">${imgs.map((it, n) => `<button data-i="${d.items.indexOf(it)}" data-act="view" style="background-image:url('${esc(it.url)}')" aria-label="Lihat foto ${n + 1}"><span>${n + 1}</span></button>`).join('')}</div>`;
  }
  $('#resFormats').innerHTML = html;
}
function fmtRow(it, isBest) {
  const i = S.current.items.indexOf(it);
  const t = { video: 'VIDEO', audio: 'AUDIO', image: 'FOTO', file: 'FILE' }[it.type] || 'FILE';
  const sub = [it.quality, (it.ext || '').toUpperCase(), fmtBytes(it.size)].filter(Boolean).join(' · ');
  const canPlay = it.type === 'video' || it.type === 'audio';
  return `<div class="fmt ${isBest ? 'best' : ''}" data-row="${i}">
    <div class="fmt-info"><b><span class="fmt-type ${it.type}">${t}</span>${esc(it.label || t)}</b><span>${esc(sub)}${isBest ? ' · REKOMENDASI' : ''}</span></div>
    <div class="fmt-btns">
      ${canPlay ? `<button class="btn btn-paper btn-sm" data-i="${i}" data-act="view" aria-label="Putar">▶</button>` : ''}
      <button class="btn btn-paper btn-sm" data-i="${i}" data-act="copy" aria-label="Salin link file">⧉</button>
      <button class="btn ${isBest ? 'btn-yellow' : 'btn-ink'} btn-sm" data-i="${i}" data-act="dl">UNDUH</button>
    </div><i class="fmt-progress"></i></div>`;
}
function pickBest(items, pref, type) {
  const pool = items.filter(i => i.type === type); if (!pool.length) return items.find(i => i.type === 'audio') || items[0];
  const h = i => parseInt(i.quality) || (/HD/i.test(i.quality) ? 1080 : /SD/i.test(i.quality) ? 480 : 0);
  const cap = pref === 'best' ? Infinity : Number(pref);
  const nowm = pool.filter(i => !/watermark$/i.test(i.label || '') || /tanpa/i.test(i.label));
  const src = nowm.length ? nowm : pool;
  return src.filter(i => h(i) <= cap).sort((a, b) => h(b) - h(a))[0] || src.sort((a, b) => h(a) - h(b))[0];
}

/* ------------------------------ FLOW: DOWNLOAD ------------------------------ */
function fileName(d, it, n) {
  const base = String(d.title || platName(d.platform)).normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_').slice(0, 50) || 'yumi';
  return `${base}_${it.quality || it.type}${n != null ? '_' + n : ''}.${it.ext || 'mp4'}`;
}

async function download(d, it, rowEl, { count = true, n = null } = {}) {
  if (count && !canDownload()) return false;
  const bar = rowEl?.querySelector('.fmt-progress');
  const name = fileName(d, it, n);
  let saved = false;
  try {
    // Lewat backend: stream dengan progress, lalu simpan sebagai blob
    const r = await fetch(it.href);
    if (!r.ok) { const j = await r.json().catch(() => ({})); const er = new Error(j.message || 'HTTP ' + r.status); er.server = true; throw er; }
    const total = Number(r.headers.get('content-length')) || it.size || 0;
    if (total > 400 * 1024 * 1024 || !r.body) { triggerNav(it.href, name); saved = true; }
    else {
      const reader = r.body.getReader(); const chunks = []; let got = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; if (bar) bar.style.width = total ? Math.min(100, got / total * 100) + '%' : '60%'; }
      const blob = new Blob(chunks, { type: r.headers.get('content-type') || 'application/octet-stream' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); saved = true;
    }
  } catch (e) {
    // CORS (mode langsung) atau stream putus: serahin ke browser
    if (!e.server && (d.direct || it.href !== it.url)) { triggerNav(it.href, name, true); saved = true; toast(d.direct ? 'Dibuka di tab baru. Tahan videonya lalu Simpan.' : 'Diunduh lewat browser.', 'warn', 4200); }
    else { toast('Gagal unduh: ' + e.message, 'err'); }
  }
  if (bar) { bar.style.width = '100%'; setTimeout(() => (bar.style.width = '0'), 1200); }
  if (saved) {
    rowEl?.classList.add('done');
    if (count) { spend(); addHistory(d, it); }
  }
  return saved;
}
function triggerNav(href, name, newTab = false) {
  const a = document.createElement('a'); a.href = href; a.download = name; a.rel = 'noopener';
  if (newTab) a.target = '_blank'; document.body.appendChild(a); a.click(); a.remove();
}

function onFormatClick(e) {
  const b = e.target.closest('[data-act], [data-allimg]'); if (!b || !S.current) return;
  const d = S.current;
  if (b.hasAttribute('data-allimg')) return downloadAllImages(d, b.closest('.fmt'));
  const it = d.items[Number(b.dataset.i)]; if (!it) return;
  if (b.dataset.act === 'copy') return navigator.clipboard.writeText(it.href.startsWith('http') ? it.href : location.origin + it.href).then(() => toast('Link file disalin. Berlaku sekitar 1 jam.', 'ok')).catch(() => toast('Gagal nyalin', 'err'));
  if (b.dataset.act === 'view') return openPlayer(it);
  if (b.dataset.act === 'dl') { b.disabled = true; b.textContent = '…'; download(d, it, b.closest('.fmt')).finally(() => { b.disabled = false; b.textContent = 'UNDUH'; }); }
}
async function downloadAllImages(d, row) {
  const imgs = d.items.filter(i => i.type === 'image'); if (!canDownload()) return;
  toast(`Ngunduh ${imgs.length} foto…`);
  let ok = 0; for (let n = 0; n < imgs.length; n++) { if (await download(d, imgs[n], null, { count: false, n: n + 1 })) ok++; const bar = row?.querySelector('.fmt-progress'); if (bar) bar.style.width = ((n + 1) / imgs.length * 100) + '%'; }
  if (ok) { spend(); addHistory(d, { label: ok + ' foto', type: 'image' }); toast(`${ok} foto tersimpan`, 'ok'); row?.classList.add('done'); }
}
function openPlayer(it) {
  const w = $('#playerWrap'); const src = esc(it.href);
  w.innerHTML = it.type === 'video' ? `<video src="${src}" controls playsinline autoplay></video>` : it.type === 'audio' ? `<audio src="${src}" controls autoplay></audio>` : `<img src="${esc(it.url)}" alt="" />`;
  $('#playerSheet').hidden = false;
}
function closePlayer() { $('#playerWrap').innerHTML = ''; $('#playerSheet').hidden = true; }

/* ------------------------------ BATCH ------------------------------ */
function batchLinks() {
  const max = C.maxBatchLinks || 5;
  const urls = [...new Set(($('#batchText').value.match(/https?:\/\/[^\s<>"']+/gi) || []).map(u => u.replace(/[),.;!?]+$/, '')))];
  $('#batchCount').textContent = `${Math.min(urls.length, max)} LINK${urls.length > max ? ` (dipotong dari ${urls.length})` : ''}`;
  return urls.slice(0, max);
}
let batchRunning = false;
async function runBatch() {
  if (batchRunning) return; const urls = batchLinks(); if (!urls.length) return toast('Tempel minimal satu link', 'err');
  const pref = $('input[name="bpref"]:checked').value;
  if ((E.enabled || S.quota) && !unli() && ((E.enabled && S.coins < urls.length) || left() < urls.length)) {
    const ok = await modal('Koin/limit kurang', `Antrian ini butuh ${urls.length} koin & ${urls.length} jatah. Sisa koin ${S.coins}, sisa limit ${left()}. Lanjut sebanyak yang cukup?`, { icon: '¢', actions: [{ label: 'BATAL', value: false }, { label: 'LANJUT', cls: 'btn-yellow', value: true }] });
    if (!ok) return;
  }
  batchRunning = true; $('#batchStart').disabled = true;
  const q = $('#queue'); q.innerHTML = urls.map((u, i) => `<div class="q" id="q${i}"><div class="q-thumb">${esc(platName(platOf(u)).slice(0, 8).toUpperCase())}</div><div class="q-body"><b>Menunggu…</b><span>${esc(u)}</span></div><span class="q-state">ANTRI</span><i class="fmt-progress"></i></div>`).join('');
  let okc = 0;
  for (let i = 0; i < urls.length; i++) {
    const el = $('#q' + i); const st = el.querySelector('.q-state'); const title = el.querySelector('b');
    if (!unli() && ((E.enabled && S.coins < E.costPerDownload) || left() <= 0)) { el.classList.add('fail'); st.textContent = left() <= 0 ? 'LIMIT HABIS' : 'KOIN HABIS'; continue; }
    el.classList.add('running'); st.textContent = 'PROSES';
    try {
      const d = await resolve(urls[i]);
      title.textContent = d.title || 'Tanpa judul';
      if (d.thumbnail) { const t = el.querySelector('.q-thumb'); t.style.backgroundImage = `url("${d.thumbnail}")`; t.textContent = ''; }
      const it = pref === 'audio' ? (d.items.find(x => x.type === 'audio') || pickBest(d.items, S.settings.quality, 'video')) : pickBest(d.items, S.settings.quality, 'video');
      st.textContent = 'UNDUH';
      const ok = await download(d, it, el, { count: true });
      el.classList.remove('running'); el.classList.add(ok ? 'ok' : 'fail'); st.textContent = ok ? 'BERES' : 'GAGAL'; if (ok) okc++;
    } catch (e) { el.classList.remove('running'); el.classList.add('fail'); st.textContent = 'GAGAL'; title.textContent = e.gate ? e.message : friendlyError(e.message, urls[i]); if (e.gate) break; }
  }
  batchRunning = false; $('#batchStart').disabled = false;
  toast(`Antrian selesai: ${okc}/${urls.length} berhasil`, okc === urls.length ? 'ok' : 'warn', 4000);
}

/* ------------------------------ HISTORY ------------------------------ */
function addHistory(d, it) {
  S.history.unshift({ id: uid(), title: d.title || 'Tanpa judul', platform: d.platform || platOf(d.source), thumb: d.thumbnail || '', source: d.source, label: [it.label, it.quality].filter(Boolean).join(' · '), date: Date.now() });
  S.history = S.history.slice(0, 200); store.set('history', S.history); renderLast(); if ($('#page-history').classList.contains('active')) renderHistory();
}
function renderLast() {
  const h = S.history[0]; const box = $('#lastBody');
  if (!h) { box.innerHTML = `<div class="last-thumb">KOSONG</div><div><b>Belum ada unduhan</b><span>Yang terakhir lu ambil nongol di sini.</span></div>`; return; }
  box.innerHTML = `<div class="last-thumb" style="${h.thumb ? `background-image:url('${esc(h.thumb)}')` : ''}">${h.thumb ? '' : esc(platName(h.platform).slice(0, 7).toUpperCase())}</div><div style="min-width:0"><b>${esc(h.title)}</b><span>${esc(platName(h.platform))} · ${fmtDate(h.date)}</span></div>`;
}
function renderHistory() {
  const plats = [...new Set(S.history.map(h => h.platform))];
  $('#histPlatforms').innerHTML = plats.length > 1 ? ['all', ...plats].map(p => `<button class="chip ${S.histPlat === p ? 'active' : ''}" data-plat="${p}">${p === 'all' ? 'SEMUA' : esc(platName(p))}</button>`).join('') : '';
  const q = S.histQuery.toLowerCase();
  const list = S.history.filter(h => (S.histTab !== 'fav' || S.favs.has(h.id)) && (S.histPlat === 'all' || h.platform === S.histPlat) && (!q || (h.title || '').toLowerCase().includes(q)));
  const box = $('#histList');
  if (!list.length) { box.innerHTML = `<div class="empty"><b>${S.histTab === 'fav' ? 'Belum ada favorit.' : q ? 'Gak ketemu.' : 'Masih kosong.'}</b><p>${S.histTab === 'fav' ? 'Tap ★ di riwayat buat nyimpen di sini.' : q ? 'Coba kata lain.' : 'Unduh sesuatu dulu, Boss.'}</p></div>`; return; }
  box.innerHTML = list.map(h => `<div class="h" data-id="${h.id}">
    <div class="h-thumb" style="${h.thumb ? `background-image:url('${esc(h.thumb)}')` : ''}">${h.thumb ? '' : esc(platName(h.platform).slice(0, 7).toUpperCase())}</div>
    <div class="h-body"><b>${esc(h.title)}</b><span>${esc(platName(h.platform))} · ${esc(h.label || '')} · ${fmtDate(h.date)}</span></div>
    <div class="h-actions"><button class="star ${S.favs.has(h.id) ? 'on' : ''}" data-h="fav" aria-label="Favorit">★</button><button data-h="again">ULANG</button><button class="del" data-h="del">HAPUS</button></div></div>`).join('');
}
function onHistClick(e) {
  const chip = e.target.closest('[data-plat]'); if (chip) { S.histPlat = chip.dataset.plat; return renderHistory(); }
  const b = e.target.closest('[data-h]'); if (!b) return; const id = b.closest('.h').dataset.id; const h = S.history.find(x => x.id === id); if (!h) return;
  if (b.dataset.h === 'fav') { S.favs.has(id) ? S.favs.delete(id) : S.favs.add(id); store.set('favs', [...S.favs]); renderHistory(); }
  if (b.dataset.h === 'del') { S.history = S.history.filter(x => x.id !== id); S.favs.delete(id); store.set('history', S.history); store.set('favs', [...S.favs]); renderHistory(); renderLast(); toast('Dihapus dari riwayat'); }
  if (b.dataset.h === 'again') { if (!h.source) return toast('Link aslinya gak kesimpen', 'err'); go('home'); processUrl(h.source); }
}

/* ------------------------------ PROFILE / AUTH ------------------------------ */
function renderProfile() {
  const name = S.user?.name || S.name;
  $('#profileName').textContent = name; $('#helloName').textContent = name.toUpperCase(); $('#nameInput').value = S.user ? (S.user.name || '') : S.name;
  $('#nameLabel').textContent = S.user ? '// NAMA & USERNAME' : '// NAMA PANGGILAN';
  $('#usernameRow').classList.toggle('hidden', !S.user); $('#usernameHint').classList.toggle('hidden', !S.user); if (S.user) $('#usernameInput').value = S.user.username || '';
  $('#profileUser').textContent = S.user?.username ? '@' + S.user.username : ''; $('#profileUser').classList.toggle('hidden', !S.user?.username);
  $('#avatarImg').src = S.photo || S.user?.photo || 'icons/avatar.jpg';
  const role = S.user ? roleLabel(S.user.role) : 'USER';
  $('#accountLabel').textContent = S.user ? `// LOGIN GOOGLE · ${role}${S.user.blocked ? ' · DIBLOKIR' : ''}` : '// MODE TAMU';
  $('#adminBtn').classList.toggle('hidden', !S.user?.staff);
  // Email disensor biar aman kalau layar keliatan orang / di-screenshot. Tap LIHAT buat nampilin.
  const H = window.YUMI_AUTH?.helpers;
  $('#profileEmail').textContent = S.user ? (S.showEmail ? S.user.email : (H?.maskEmail(S.user.email) || '')) : 'Data disimpan di perangkat ini.';
  $('#emailToggle').classList.toggle('hidden', !S.user); $('#emailToggle').textContent = S.showEmail ? 'SEMBUNYIIN' : 'LIHAT';
  const auth = window.YUMI_AUTH || {};
  $('#loginBtn').classList.toggle('hidden', !!S.user); $('#logoutBtn').classList.toggle('hidden', !S.user);
  $('#loginBtn').disabled = !auth.enabled;
  $('#loginHint').textContent = auth.enabled ? (S.user ? (S.user.blocked ? 'Akun ini diblokir admin. Hubungi creator kalau merasa salah.' : '') : (site().requireLogin ? 'Download wajib login. Pakai akun Google lu.' : 'Login biar nama & foto ikut akun Google lu.')) : 'Login Google belum diaktifin. Sementara pakai mode tamu dulu.';
  renderPremium();
  const used = new Blob([JSON.stringify(localStorage)]).size; $('#storageInfo').textContent = `${S.history.length} riwayat · ${fmtBytes(used)} kepake di HP ini`;
}
const roleLabel = (r) => (window.YUMI_AUTH?.helpers?.roleName(r, site()) || String(r || 'user').toUpperCase());
let greeted = sessionStorage.getItem('yuuzi_greeted') === '1';
window.addEventListener('yumi:login', e => {
  const same = S.user && S.user.uid === e.detail?.uid && S.user.role === e.detail?.role;
  S.user = e.detail; renderProfile(); renderStats(); if (!same || !S.quota) loadQuota();
  if (!greeted) { greeted = true; sessionStorage.setItem('yuuzi_greeted', '1'); toast('Halo, ' + (S.user.name || 'Boss') + (S.user.staff ? ' · ' + roleLabel(S.user.role).toLowerCase() : ''), 'ok'); }
});
// sisa jatah harian dari server
async function loadQuota() {
  try {
    const tok = await window.YUMI_AUTH?.token?.(); if (!tok) return;
    const r = await fetch(API + '/api/quota', { headers: { Authorization: 'Bearer ' + tok }, cache: 'no-store' }); const j = await r.json();
    if (j.ok && j.gate) { S.quota = { limit: j.limit, used: j.used, left: j.left }; renderStats(); }
  } catch {}
}
window.addEventListener('yumi:site', e => applySite(e.detail));

// Setelan dari Admin Panel (Firestore public/site)
function applySite(st) {
  if (!st) return;
  const name = (st.siteName || 'YUZI✦').trim();
  $('.brand-mark').textContent = name; document.title = name + ' Media Downloader';
  applyMaintenance();
  if (st.announcement) { const a = $('#announce'); a.className = 'announce ' + (st.announcementTone || 'yellow'); $('#announceText').textContent = st.announcement; }
  $$('#platformGrid .plat').forEach(b => b.classList.toggle('off', st.platforms?.[b.dataset.ex] === false));
  // Link TikTok & WhatsApp dev dari Admin Panel (kalau kosong pakai config.js)
  if (st.dev?.tiktok) $('#tiktokLink').href = st.dev.tiktok;
  if (st.dev?.whatsapp) { C.creator = { ...C.creator, whatsapp: String(st.dev.whatsapp).replace(/\D/g, '') }; $('#waLink').href = 'https://wa.me/' + C.creator.whatsapp; }
  if (st.dev?.name) { C.creator = { ...C.creator, name: String(st.dev.name).slice(0, 40) }; $$('[data-creator]').forEach(el => (el.textContent = C.creator.name)); }
  if (st.dev?.photo && /^(https:\/\/|data:image\/)/.test(st.dev.photo)) $('#devPhoto').src = st.dev.photo;
  setupMusic(st.music);
  renderProfile(); renderStats();
}
window.addEventListener('yumi:logout', () => { S.user = null; S.quota = null; greeted = false; sessionStorage.removeItem('yuuzi_greeted'); renderProfile(); renderStats(); });
window.addEventListener('yumi:auth-ready', renderProfile);

/* ------------------------------ PREMIUM (beli lewat WA dev) ------------------------------ */
function renderPremium() {
  const pr = site().premium || {}; const card = $('#premiumCard');
  const wa = String(C.creator?.whatsapp || '').replace(/\D/g, '');
  card.classList.toggle('hidden', pr.enabled === false || !wa || /X/.test(C.creator?.whatsapp || ''));
  const role = pr.role || 'premium'; const isPrem = S.user && (S.user.staff || S.user.role === role);
  $('#premTitle').textContent = isPrem ? 'Lu udah ' + roleLabel(S.user.staff ? S.user.role : role) : 'Upgrade ke ' + roleLabel(role);
  const lim = site().roles?.[role]?.dailyLimit;
  const perks = (pr.perks && pr.perks.length ? pr.perks : [lim != null ? (Number(lim) < 0 ? 'Download unli tiap hari' : `Limit ${lim} download per hari`) : 'Limit download lebih gede']);
  $('#premPerks').innerHTML = perks.map(x => `<li>${esc(x)}</li>`).join('');
  $('#premPrice').textContent = pr.price || ''; $('#premPrice').classList.toggle('hidden', !pr.price);
  $('#premBuy').classList.toggle('hidden', !!isPrem); $('#premHint').classList.toggle('hidden', !!isPrem);
}
function buyPremium() {
  if (window.YUMI_AUTH?.enabled && !S.user) { toast('Login dulu biar dev tau akun mana yang di-upgrade', 'warn', 3500); return; }
  const pr = site().premium || {}; const wa = String(C.creator?.whatsapp || '').replace(/\D/g, '');
  const who = S.user ? `\nUsername: ${S.user.username ? '@' + S.user.username : '-'}\nNama: ${S.user.name || '-'}\nID akun: ${S.user.uid}` : '';
  const msg = `Halo ${C.creator?.name || 'dev'}, gw mau beli ${roleLabel(pr.role || 'premium')} YUZI✦${pr.price ? ' (' + pr.price + ')' : ''}.${who}`;
  window.open('https://wa.me/' + wa + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
}

/* ------------------------------ MUSIK (diatur dari Admin Panel) ------------------------------ */
// Browser HP gak ngizinin musik bunyi sendiri sebelum user nyentuh layar, jadi mulainya pas tap pertama.
const music = { el: null, url: '', key: '' };
const MUSIC_API = API + '/api/music';
// musik upload: dipecah per 4 MB di server, digabung jadi satu file di HP, terus disimpen di cache biar buka halaman lain gak download ulang
async function uploadedMusicUrl() {
  const info = await fetch(MUSIC_API, { cache: 'no-store' }).then(r => r.json()).catch(() => null);
  if (!info?.ok) return null;
  const cacheKey = MUSIC_API + '?file=' + info.id;
  let blob = null;
  try { const c = await caches.open('yuuzi-music'); const hit = await c.match(cacheKey); if (hit) blob = await hit.blob(); } catch {}
  if (!blob) {
    const parts = [];
    for (let i = 0; i < info.parts; i++) { const r = await fetch(MUSIC_API + '?part=' + i); if (!r.ok) return null; parts.push(await r.arrayBuffer()); }
    blob = new Blob(parts, { type: info.type || 'audio/mpeg' });
    try { const c = await caches.open('yuuzi-music'); for (const k of await c.keys()) await c.delete(k); await c.put(cacheKey, new Response(blob, { headers: { 'content-type': blob.type } })); } catch {}
  }
  return { url: URL.createObjectURL(blob), key: 'up:' + info.id };
}
function autoStart() {
  if (!music.el || store.get('musicOff2', false)) return;
  const t = Number(sessionStorage.getItem('yuuzi_music_t_' + music.key) || 0); if (t && !music.el.currentTime) { try { music.el.currentTime = t; } catch {} }
  music.el.play().catch(() => {
    const evs = ['pointerdown', 'touchstart', 'keydown', 'scroll', 'click'];
    const start = () => { evs.forEach(ev => removeEventListener(ev, start, true)); if (!store.get('musicOff2', false)) music.el?.play().catch(() => {}); };
    evs.forEach(ev => addEventListener(ev, start, { capture: true, passive: true }));
  });
}
addEventListener('pagehide', () => { if (music.el && music.key) sessionStorage.setItem('yuuzi_music_t_' + music.key, String(music.el.currentTime || 0)); });
let musicSeq = 0;
async function setupMusic(m) {
  const btn = $('#musicBtn'); const seq = ++musicSeq;
  let src = null;
  if (m?.upload) src = await uploadedMusicUrl().catch(() => null);
  if (seq !== musicSeq) return;
  if (!src && m?.url) src = { url: m.url, key: 'url:' + m.url };
  if (!src) { btn.classList.add('hidden'); if (music.el) { music.el.pause(); music.el = null; music.key = ''; } return; }
  btn.classList.remove('hidden');
  if (music.key !== src.key) {
    if (music.el) music.el.pause();
    music.key = src.key; music.url = src.url; music.el = new Audio(src.url); music.el.loop = true; music.el.preload = 'auto';
    music.el.addEventListener('play', musicUi); music.el.addEventListener('pause', musicUi);
  }
  music.el.volume = Math.min(1, Math.max(0, Number(m.volume ?? 0.5)));
  btn.title = m.title ? 'Musik: ' + m.title : 'Musik';
  musicUi();
  if (m.autoplay !== false) autoStart();
}
function musicUi() { const on = music.el && !music.el.paused; const b = $('#musicBtn'); b.setAttribute('aria-pressed', String(!!on)); b.querySelector('b').textContent = on ? '♪ ON' : '♪ OFF'; }
function toggleMusic() {
  if (!music.el) return;
  if (music.el.paused) { store.set('musicOff2', false); music.el.play().catch(() => toast('Musik gak bisa diputer', 'err')); }
  else { store.set('musicOff2', true); music.el.pause(); }
}

function setSwitch(id, on) { $(id).setAttribute('aria-checked', String(!!on)); }
function applySettings() {
  document.documentElement.classList.toggle('dark', S.settings.dark);
  localStorage.setItem('yumi_theme', S.settings.dark ? 'dark' : 'light');
  setSwitch('#swDark', S.settings.dark); setSwitch('#swAuto', S.settings.auto); setSwitch('#swSound', S.settings.sound);
  $('#selQuality').value = S.settings.quality;
  document.querySelector('meta[name="theme-color"]').content = S.settings.dark ? '#121212' : '#FFD400';
}
function toggleSetting(k) { S.settings[k] = !S.settings[k]; store.set('settings', S.settings); applySettings(); }

/* ------------------------------ INPUT ------------------------------ */
function onType() {
  const v = $('#urlInput').value.trim(); const p = v ? platOf(extractUrl(v) || v) : null;
  const tag = $('#platformTag'); const field = $('#field');
  tag.textContent = p ? (p === 'other' ? 'LAINNYA' : platName(p).toUpperCase()) : 'AUTO';
  field.style.setProperty('--pc', p && P[p] ? P[p].color : 'var(--paper-2)');
  tag.style.color = !p ? '' : P[p]?.dark ? '#F4ECD8' : '#111';
  $('#clearBtn').classList.toggle('hidden', !v);
}

/* ------------------------------ PWA ------------------------------ */
function initPWA() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.deferredInstall = e; if (!store.get('installDismissed', false)) $('#installBanner').classList.remove('hidden'); });
  $('#installBtn').onclick = async () => { if (!S.deferredInstall) return; S.deferredInstall.prompt(); await S.deferredInstall.userChoice; S.deferredInstall = null; $('#installBanner').classList.add('hidden'); };
  $('#installClose').onclick = () => { $('#installBanner').classList.add('hidden'); store.set('installDismissed', true); };
  addEventListener('offline', () => ($('#offlineScreen').hidden = false));
  addEventListener('online', () => { $('#offlineScreen').hidden = true; checkApi(); });
}

/* ------------------------------ MAINTENANCE: semua kena, kecuali OWNER ------------------------------ */
function isOwnerNow() { const A = window.YUMI_AUTH || {}; return !!(A.user?.email && A.helpers?.isAdminEmail?.(A.user.email)); }
function inMaintenance() { const st = window.YUMI_AUTH?.site || {}; return !!(C.maintenance || st.maintenance) && !isOwnerNow(); }
function applyMaintenance() {
  const on = !!(C.maintenance || window.YUMI_AUTH?.site?.maintenance);
  $('#maintenanceScreen').hidden = !inMaintenance();
  if (on && isOwnerNow() && !applyMaintenance.told) { applyMaintenance.told = true; toast('Maintenance NYALA. Cuma lu (owner) yang bisa masuk.', 'warn', 4500); }
}
window.addEventListener('yumi:login', applyMaintenance);
window.addEventListener('yumi:logout', applyMaintenance);
window.addEventListener('yumi:auth-ready', applyMaintenance);

/* ------------------------------ INIT ------------------------------ */
function init() {
  applyMaintenance();
  $('#ownerLoginBtn').onclick = async () => { try { await window.YUMI_AUTH.login(); } catch (e) { toast(e.message || 'Login gagal', 'err'); } };
  const qp = new URLSearchParams(location.search);
  if (qp.has('denied')) setTimeout(() => toast('Kamu bukan admin', 'err', 3500), 300);
  if (qp.has('needlogin')) setTimeout(() => { toast('Login dulu pakai akun admin', 'warn', 3500); go('profile'); }, 300);
  if (qp.has('denied') || qp.has('needlogin')) history.replaceState(null, '', location.pathname + location.hash);
  $('#adminBtn').onclick = () => (location.href = 'admin.html');
  $$('[data-creator]').forEach(el => (el.textContent = C.creator?.name || 'Yuumi'));
  $('#tiktokLink').href = C.creator?.tiktok || '#'; $('#waLink').href = 'https://wa.me/' + (C.creator?.whatsapp || '');
  $('#ver').textContent = C.version || '2.0'; $('#batchMax').textContent = C.maxBatchLinks || 5;
  if (C.announcement?.text) { $('#announce').classList.remove('hidden'); $('#announce').classList.add(C.announcement.tone || 'yellow'); $('#announceText').textContent = C.announcement.text; }
  const qs = C.quotes || []; $('#dailyQuote').textContent = qs.length ? '“' + qs[Math.floor(Date.now() / 864e5) % qs.length] + '”' : '';
  const tips = ['TIKTOK TANPA WATERMARK', 'YOUTUBE SAMPAI 1080P', 'REELS & FOTO SLIDE', 'PILIH KUALITAS SENDIRI', 'RIWAYAT CUMA DI HP LU', 'TEKAN / BUAT FOKUS', 'SHARE LANGSUNG DARI APLIKASI KE YUMI'];
  $('#tickerTrack').innerHTML = [...tips, ...tips].map(t => `<span>${t}</span>`).join('');
  $('#platformGrid').innerHTML = Object.entries(P).map(([k, p]) => `<button class="plat ${p.dark ? 'dark-tile' : ''}" style="--pc:${p.color}" data-ex="${k}"><b>${p.name}</b><span>${p.what}</span></button>`).join('');

  const tickClock = () => ($('#clock').textContent = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
  tickClock(); setInterval(tickClock, 15000);

  // events
  document.addEventListener('click', e => { if (e.target.closest('button, .btn')) tick(); }, true);
  $$('[data-goto]').forEach(b => b.addEventListener('click', () => go(b.dataset.goto, { focus: b.hasAttribute('data-focus') })));
  $('#urlForm').addEventListener('submit', e => { e.preventDefault(); processUrl($('#urlInput').value); });
  $('#urlInput').addEventListener('input', onType);
  $('#urlInput').addEventListener('paste', e => { const t = (e.clipboardData || window.clipboardData)?.getData('text'); if (S.settings.auto && extractUrl(t)) { e.preventDefault(); processUrl(t); } });
  $('#clearBtn').onclick = () => { $('#urlInput').value = ''; onType(); $('#urlInput').focus(); };
  $('#pasteBtn').onclick = async () => {
    try { const t = await navigator.clipboard.readText(); if (!t) return toast('Clipboard kosong', 'warn'); $('#urlInput').value = t; onType(); if (S.settings.auto) processUrl(t); }
    catch { toast('Browser gak ngizinin baca clipboard. Tahan kolom lalu Tempel.', 'warn', 4000); $('#urlInput').focus(); }
  };
  $('#retryBtn').onclick = () => processUrl(lastUrl || $('#urlInput').value);
  $('#newBtn').onclick = () => { setView(null); $('#urlInput').value = ''; onType(); scrollTo({ top: 0, behavior: 'smooth' }); $('#urlInput').focus(); };
  $('#copySourceBtn').onclick = () => S.current && navigator.clipboard.writeText(S.current.source).then(() => toast('Link asli disalin', 'ok'));
  $('#shareBtn').onclick = () => { if (!S.current) return; const data = { title: S.current.title || 'YUMI', url: S.current.source }; navigator.share ? navigator.share(data).catch(() => {}) : navigator.clipboard.writeText(data.url).then(() => toast('Link disalin', 'ok')); };
  $('#resFormats').addEventListener('click', onFormatClick);
  $('#platformGrid').addEventListener('click', e => { const b = e.target.closest('[data-ex]'); if (!b) return; const p = P[b.dataset.ex]; toast(`Contoh: ${p.ex}`, '', 4200); $('#urlInput').focus(); });
  $('#checkinBtn').onclick = checkin; $('#coinPill').onclick = () => go('profile');
  $('#apiStatus').onclick = () => checkApi(true); $('#checkServerBtn').onclick = () => checkApi(true);
  $$('[data-report]').forEach(b => b.onclick = () => window.open(`https://wa.me/${C.creator?.whatsapp || ''}?text=${encodeURIComponent(`Halo ${C.creator?.name || ''}, lapor error di YUZI✦\nLink: ${lastUrl || '-'}\nPesan: ${$('#errText').textContent || '-'}`)}`, '_blank'));
  $('[data-close-player]').onclick = closePlayer; $('#playerSheet').addEventListener('click', e => { if (e.target.id === 'playerSheet') closePlayer(); });
  $('[data-close-offline]').onclick = () => ($('#offlineScreen').hidden = true);

  $('#batchText').addEventListener('input', batchLinks); $('#batchStart').onclick = runBatch;
  $('#histList').addEventListener('click', onHistClick); $('#histPlatforms').addEventListener('click', onHistClick);
  $('#histSearch').addEventListener('input', e => { S.histQuery = e.target.value; renderHistory(); });
  $$('[data-hist]').forEach(b => b.onclick = () => { S.histTab = b.dataset.hist; $$('[data-hist]').forEach(x => x.classList.toggle('active', x === b)); renderHistory(); });

  $('#saveNameBtn').onclick = async () => {
    const n = $('#nameInput').value.trim(); if (!n) return toast('Nama gak boleh kosong', 'err');
    if (!S.user) { S.name = n.slice(0, 24); store.set('name', S.name); renderProfile(); return toast('Nama disimpan', 'ok'); }
    const b = $('#saveNameBtn'); b.disabled = true;
    try { await window.YUMI_AUTH.saveProfile({ displayName: n, username: $('#usernameInput').value }); toast('Profil disimpan', 'ok'); }
    catch (e) { toast(e.message || 'Gagal nyimpen', 'err', 4000); }
    b.disabled = false;
  };
  $('#emailToggle').onclick = () => { S.showEmail = !S.showEmail; renderProfile(); };
  $('#musicBtn').onclick = toggleMusic; $('#premBuy').onclick = buyPremium;
  $('#photoBtn').onclick = () => $('#photoInput').click();
  $('#photoInput').onchange = e => { const f = e.target.files[0]; if (!f) return; const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); const s = 256; c.width = c.height = s; const m = Math.min(img.width, img.height); c.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, s, s); S.photo = c.toDataURL('image/jpeg', .85); store.set('photo', S.photo); renderProfile(); toast('Foto diganti', 'ok'); URL.revokeObjectURL(img.src); }; img.src = URL.createObjectURL(f); };
  $('#swDark').onclick = () => toggleSetting('dark'); $('#swAuto').onclick = () => toggleSetting('auto'); $('#swSound').onclick = () => toggleSetting('sound');
  $('#selQuality').onchange = e => { S.settings.quality = e.target.value; store.set('settings', S.settings); };
  $('#loginBtn').onclick = async () => { const a = window.YUMI_AUTH; if (!a?.enabled) return toast('Login Google belum diaktifin', 'warn'); try { await a.login(); } catch (e) { toast('Login gagal: ' + (e.code || e.message), 'err'); } };
  $('#logoutBtn').onclick = () => window.YUMI_AUTH?.logout?.();
  $('#exportBtn').onclick = () => { const blob = new Blob([JSON.stringify({ app: 'yumi', v: 2, at: new Date().toISOString(), history: S.history, favs: [...S.favs] }, null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `yumi-riwayat-${todayKey()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); };
  $('#importBtn').onclick = () => $('#importInput').click();
  $('#importInput').onchange = async e => { try { const j = JSON.parse(await e.target.files[0].text()); if (!Array.isArray(j.history)) throw 0; const ids = new Set(S.history.map(h => h.id)); const add = j.history.filter(h => h && h.id && !ids.has(h.id)); S.history = [...add, ...S.history].sort((a, b) => b.date - a.date).slice(0, 200); (j.favs || []).forEach(f => S.favs.add(f)); store.set('history', S.history); store.set('favs', [...S.favs]); renderHistory(); renderLast(); renderProfile(); toast(`${add.length} riwayat diimpor`, 'ok'); } catch { toast('File-nya bukan ekspor YUMI', 'err'); } e.target.value = ''; };
  $('#wipeBtn').onclick = async () => { const ok = await modal('Hapus semua?', 'Riwayat & favorit di HP ini hilang permanen. Koin gak ikut kehapus.', { icon: '✕', actions: [{ label: 'BATAL', value: false }, { label: 'HAPUS', cls: 'btn-red', value: true }] }); if (!ok) return; S.history = []; S.favs.clear(); store.set('history', []); store.set('favs', []); renderHistory(); renderLast(); renderProfile(); toast('Riwayat bersih'); };

  document.addEventListener('keydown', e => {
    if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); go('home'); $('#urlInput').focus(); }
    if (e.key === 'Escape') { closePlayer(); $('#modal').hidden = true; }
  });

  // akun dari cache: Profil langsung keisi, gak nunggu Firebase nyambung (biar gak kedip logout-login)
  try { const c = JSON.parse(localStorage.getItem('yuuzi_profile') || 'null'); if (c?.user && !S.user) S.user = c.user; } catch {}
  applySettings(); renderStats(); renderLast(); renderProfile(); onType(); initPWA(); checkApi();
  // firebase.js bisa aja udah selesai duluan sebelum file ini jalan
  const A0 = window.YUMI_AUTH; if (A0?.site) applySite(A0.site); if (A0?.user) { S.user = { ...A0.user, role: A0.profile?.role || 'user', blocked: !!A0.profile?.blocked }; renderProfile(); }

  // deep link: ?url= / share target / #page
  const sp = new URLSearchParams(location.search); const shared = sp.get('url') || sp.get('text') || sp.get('title');
  if (shared && extractUrl(shared)) { history.replaceState(null, '', location.pathname); setTimeout(() => processUrl(shared), 400); }
  else if (/^#(batch|history|profile|tools)$/.test(location.hash)) go(location.hash.slice(1));
}

document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();

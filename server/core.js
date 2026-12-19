/**
 * YUMI core: deteksi platform, provider, normalisasi, token unduh.
 * Dipakai bareng oleh server.js (VPS/panel) dan netlify/functions (Netlify).
 */
'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');
let btch = null;
try { btch = require('btch-downloader'); } catch { console.warn('[yumi] btch-downloader tidak terpasang, provider btch dimatikan'); }

/* ============================== CONFIG ============================== */
const SECRET = process.env.YUMI_SECRET || (globalThis.__yumiSecret ||= crypto.randomBytes(32).toString('hex'));
const COOKIES = process.env.YTDLP_COOKIES || path.join(__dirname, 'cookies.txt');
const TOKEN_TTL = 60 * 60 * 1000;      // link unduh berlaku 1 jam
const CACHE_TTL = 10 * 60 * 1000;      // hasil resolve di-cache 10 menit
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
const YTDLP = (() => {
  if (process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME) return null; // serverless: gak ada yt-dlp
  for (const bin of [process.env.YTDLP_PATH, path.join(__dirname, 'bin', 'yt-dlp'), 'yt-dlp'].filter(Boolean)) {
    try { execFileSync(bin, ['--version'], { stdio: 'ignore', timeout: 8000 }); return bin; } catch {}
  }
  return null;
})();

/* ============================== UTIL ============================== */
const PLATFORMS = [
  ['tiktok', /(^|\.)tiktok\.com|vt\.tiktok|vm\.tiktok/i],
  ['youtube', /youtube\.com|youtu\.be/i],
  ['instagram', /instagram\.com|instagr\.am/i],
  ['facebook', /facebook\.com|fb\.watch|fb\.com/i],
  ['twitter', /(^|\.)(twitter|x)\.com/i],
  ['threads', /threads\.(net|com)/i],
  ['pinterest', /pinterest\.|pin\.it/i],
  ['capcut', /capcut\.com/i],
  ['spotify', /spotify\.com/i],
  ['soundcloud', /soundcloud\.com/i],
  ['mediafire', /mediafire\.com/i],
  ['gdrive', /drive\.google\.com|docs\.google\.com/i],
  ['douyin', /douyin\.com/i],
  ['snackvideo', /snackvideo\.com/i],
];

function detect(url) {
  try { const h = new URL(url).hostname; for (const [n, re] of PLATFORMS) if (re.test(h)) return n; } catch {}
  return 'other';
}

function extractUrl(text) {
  const m = String(text || '').match(/https?:\/\/[^\s<>"']+/i);
  return m ? m[0].replace(/[),.;!?]+$/, '') : null;
}

function isHttp(s) { return typeof s === 'string' && /^https?:\/\/\S+$/i.test(s); }

function withTimeout(p, ms, label) {
  let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(label + ' timeout')), ms); })]).finally(() => clearTimeout(t));
}

function slug(s, max = 60) {
  return String(s || 'yumi').normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_').slice(0, max) || 'yumi';
}

function fmtDuration(sec) {
  sec = Math.round(Number(sec) || 0); if (!sec) return null;
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}

/* ------------------- token unduh (anti open-proxy) ------------------- */
function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', SECRET).update(body).digest('base64url').slice(0, 32);
  return body + '.' + mac;
}
function verify(token) {
  const [body, mac] = String(token || '').split('.');
  if (!body || !mac) return null;
  const good = crypto.createHmac('sha256', SECRET).update(body).digest('base64url').slice(0, 32);
  if (mac.length !== good.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good))) return null;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.exp > Date.now() ? p : null; } catch { return null; }
}

/* ======================== NORMALIZER ======================== */
// Bentuk akhir:
// { platform, title, author, thumbnail, duration, items: [{ type, label, quality, ext, url, size }] }
function makeResult(platform, meta, items, provider) {
  const seen = new Set();
  items = items.filter(i => i && isHttp(i.url) && !seen.has(i.url) && seen.add(i.url));
  return {
    platform, provider,
    title: (meta.title || '').toString().trim().slice(0, 200) || null,
    author: meta.author || null,
    thumbnail: isHttp(meta.thumbnail) ? meta.thumbnail : null,
    duration: meta.duration || null,
    items,
  };
}

const EXT_BY_TYPE = { video: 'mp4', audio: 'mp3', image: 'jpg', file: 'bin' };

function guessType(keyPath, url) {
  const k = keyPath.toLowerCase(); const u = url.toLowerCase().split('?')[0];
  if (/thumb|cover|avatar|profile_pic|poster|preview/.test(k)) return 'thumb';
  if (/\.(mp3|m4a|aac|ogg|opus|wav|flac)$/.test(u) || /audio|music|mp3|sound/.test(k)) return 'audio';
  if (/\.(mp4|mov|webm|m3u8|mkv)$/.test(u) || /video|hd|sd|play|mp4|nowm|wm/.test(k)) return 'video';
  if (/\.(jpe?g|png|webp|gif|heic)$/.test(u) || /image|img|photo|picture|slide/.test(k)) return 'image';
  if (/download|link|file|url|result/.test(k)) return 'file';
  return null;
}

// Jalan-jalan di objek respons apa pun, kumpulin semua URL media.
function harvest(obj, platform, provider) {
  const meta = {}; const items = []; const thumbs = [];
  (function walk(v, kp, depth) {
    if (depth > 7 || v == null) return;
    if (typeof v === 'string') {
      const key = kp.split('.').pop() || '';
      if (!isHttp(v)) {
        if (!meta.title && /^(title|caption|desc|description|name)$/i.test(key) && v.length > 1) meta.title = v;
        if (!meta.author && /^(author|username|nickname|creator|owner|artist)$/i.test(key)) meta.author = v;
        return;
      }
      if (/(^|\.)(user|author|owner|uploader)\.|profile|permalink|share_?url|webpage/i.test(kp)) return; // link profil, bukan media
      const t = guessType(kp, v);
      if (t === 'thumb') { thumbs.push(v); return; }
      if (t) items.push({ type: t, label: labelFrom(kp, t), quality: qualityFrom(kp), ext: EXT_BY_TYPE[t], url: v });
      return;
    }
    if (typeof v === 'number' && /duration/i.test(kp) && !meta.duration) { meta.duration = fmtDuration(v); return; }
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, kp + '.' + i, depth + 1)); return; }
    if (typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, kp ? kp + '.' + k : k, depth + 1);
  })(obj, '', 0);
  // Pinterest/Threads sering cuma kasih gambar di key "image": jangan dibuang jadi thumbnail
  if (!items.length && thumbs.length && /pinterest|threads|instagram/.test(platform)) {
    const best = thumbs.find(u => /originals|1080|_n\.jpg/.test(u)) || thumbs[thumbs.length - 1];
    items.push({ type: 'image', label: 'Gambar', quality: 'Original', ext: 'jpg', url: best });
  }
  // Gambar sama beda ukuran (pinimg 236x/474x/originals): sisakan versi terbesar
  const imgBest = {};
  const rank = u => (/originals/.test(u) ? 1e6 : Number((u.match(/\/(\d+)x/) || [])[1] || 0));
  items.filter(i => i.type === 'image').forEach(i => { const key = i.url.split('?')[0].split('/').pop(); if (!imgBest[key] || rank(i.url) > rank(imgBest[key].url)) imgBest[key] = i; });
  const keepImg = new Set(Object.values(imgBest));
  for (let i = items.length - 1; i >= 0; i--) if (items[i].type === 'image' && !keepImg.has(items[i])) items.splice(i, 1);
  items.forEach(i => { if (i.type === 'image' && /originals/.test(i.url)) i.quality = 'Original'; });
  // buang "file" yang ternyata cuma halaman web biasa kalau sudah ada media lain
  if (items.some(i => i.type !== 'file')) for (let i = items.length - 1; i >= 0; i--) if (items[i].type === 'file' && !/\.\w{2,5}($|\?)/.test(items[i].url.split('?')[0].split('/').pop())) items.splice(i, 1);
  meta.thumbnail = thumbs.find(u => /cover|thumb|originals/.test(u)) || thumbs[0] || (items.find(i => i.type === 'image') || {}).url;
  if (meta.author && typeof meta.author === 'object') meta.author = null;
  return makeResult(platform, meta, items, provider);
}

function labelFrom(kp, type) {
  const k = kp.toLowerCase();
  if (type === 'audio') return 'Audio';
  if (type === 'image') return 'Gambar';
  if (type === 'file') return 'File';
  if (/nowm|no_?watermark/.test(k)) return 'Video tanpa watermark';
  if (/(^|\W)wm|watermark/.test(k)) return 'Video watermark';
  if (/hd/.test(k)) return 'Video HD';
  if (/sd|normal/.test(k)) return 'Video SD';
  return 'Video';
}
function qualityFrom(s) {
  s = String(s).split('.').pop();
  const m = s.match(/(2160|1440|1080|720|480|360|240|144)p?/); if (m) return m[1] + 'p';
  if (/\bhd\b|_hd|hdplay|HD/i.test(s)) return 'HD';
  if (/\bsd\b|normal/i.test(s)) return 'SD';
  return null;
}

/* ============================ PROVIDERS ============================ */
// 1) TikTok via tikwm: paling stabil, dukung foto slide + audio
async function tikwm(url) {
  const r = await fetch('https://www.tikwm.com/api/?hd=1&url=' + encodeURIComponent(url), { headers: { 'User-Agent': UA } });
  const j = await r.json();
  if (j.code !== 0 || !j.data) throw new Error(j.msg || 'tikwm gagal');
  const d = j.data; const fix = u => (u && u.startsWith('/') ? 'https://www.tikwm.com' + u : u);
  const items = [];
  if (Array.isArray(d.images) && d.images.length) {
    d.images.forEach((u, i) => items.push({ type: 'image', label: 'Foto ' + (i + 1), quality: 'Slide', ext: 'jpg', url: fix(u) }));
  } else {
    if (d.hdplay) items.push({ type: 'video', label: 'Video HD tanpa watermark', quality: 'HD', ext: 'mp4', url: fix(d.hdplay), size: d.hd_size || null });
    if (d.play) items.push({ type: 'video', label: 'Video tanpa watermark', quality: 'SD', ext: 'mp4', url: fix(d.play), size: d.size || null });
    if (d.wmplay) items.push({ type: 'video', label: 'Video watermark', quality: 'SD', ext: 'mp4', url: fix(d.wmplay), size: d.wm_size || null });
  }
  const music = d.music_info?.play || d.music;
  if (music) items.push({ type: 'audio', label: 'Audio ' + (d.music_info?.title ? '· ' + d.music_info.title : ''), quality: 'MP3', ext: 'mp3', url: fix(music) });
  return makeResult('tiktok', { title: d.title, author: d.author?.unique_id ? '@' + d.author.unique_id : d.author?.nickname, thumbnail: fix(d.origin_cover || d.cover), duration: fmtDuration(d.duration) }, items, 'tikwm');
}

// 2) yt-dlp: serbaguna, butuh binary. YouTube/IG di IP server sering minta cookies.txt
function ytdlp(url, platform) {
  if (!YTDLP) return Promise.reject(new Error('yt-dlp tidak ada'));
  return new Promise((resolve, reject) => {
    const args = ['-J', '--no-playlist', '--no-warnings', '--socket-timeout', '15', url];
    if (fs.existsSync(COOKIES)) args.unshift('--cookies', COOKIES);
    const p = spawn(YTDLP, args); let out = '', err = '';
    const kill = setTimeout(() => p.kill('SIGKILL'), 40000);
    p.stdout.on('data', d => (out += d)); p.stderr.on('data', d => (err += d));
    p.on('close', code => {
      clearTimeout(kill);
      if (code !== 0) return reject(new Error((err.split('\n').find(l => l.startsWith('ERROR')) || 'yt-dlp gagal').slice(0, 200)));
      try {
        const j = JSON.parse(out); const items = [];
        const fmts = (j.formats || []).filter(f => f.url && !/m3u8|dash|mhtml/.test(f.protocol || '') && f.ext !== 'mhtml');
        // Video yang sudah ada suaranya (tanpa perlu merge ffmpeg), ambil terbaik per resolusi
        const byH = {};
        fmts.filter(f => f.vcodec !== 'none' && f.acodec !== 'none').forEach(f => {
          const h = f.height || 0; const cur = byH[h];
          if (!cur || (f.ext === 'mp4' && cur.ext !== 'mp4') || (f.tbr || 0) > (cur.tbr || 0)) byH[h] = f;
        });
        Object.values(byH).sort((a, b) => (b.height || 0) - (a.height || 0)).forEach(f =>
          items.push({ type: 'video', label: 'Video', quality: f.height ? f.height + 'p' : (f.format_note || null), ext: f.ext || 'mp4', url: f.url, size: f.filesize || f.filesize_approx || null }));
        const aud = fmts.filter(f => f.vcodec === 'none' && f.acodec !== 'none').sort((a, b) => (b.abr || 0) - (a.abr || 0))[0];
        if (aud) items.push({ type: 'audio', label: 'Audio', quality: aud.abr ? Math.round(aud.abr) + 'kbps' : null, ext: aud.ext || 'm4a', url: aud.url, size: aud.filesize || null });
        if (!items.length && j.url) items.push({ type: j.vcodec === 'none' ? 'audio' : 'video', label: 'File', quality: null, ext: j.ext || 'mp4', url: j.url });
        resolve(makeResult(platform, { title: j.title || j.description, author: j.uploader || j.channel, thumbnail: j.thumbnail, duration: fmtDuration(j.duration) }, items, 'yt-dlp'));
      } catch (e) { reject(new Error('Output yt-dlp tidak terbaca')); }
    });
  });
}

// 3) btch-downloader: fallback banyak platform (FB, Pinterest, MediaFire, CapCut, GDrive, Spotify, Threads...)
function btchCall(fn) {
  return async (url, platform) => {
    if (!btch || typeof btch[fn] !== 'function') throw new Error('btch.' + fn + ' tidak ada');
    const res = await btch[fn](url);
    if (!res || res.status === false || res.error) throw new Error(res?.error || res?.message || 'btch.' + fn + ' gagal');
    const out = harvest(res, platform, 'btch.' + fn);
    if (!out.items.length) throw new Error('btch.' + fn + ' kosong');
    return out;
  };
}

const CHAIN = {
  tiktok: [tikwm, btchCall('ttdl'), ytdlp],
  youtube: [ytdlp, btchCall('youtube')],
  instagram: [btchCall('igdl'), ytdlp],
  facebook: [btchCall('fbdown'), ytdlp],
  twitter: [ytdlp, btchCall('twitter')],
  threads: [btchCall('threads'), ytdlp],
  pinterest: [btchCall('pinterest'), ytdlp],
  capcut: [btchCall('capcut')],
  spotify: [btchCall('spotify')],
  soundcloud: [btchCall('soundcloud'), ytdlp],
  mediafire: [btchCall('mediafire')],
  gdrive: [btchCall('gdrive')],
  douyin: [btchCall('douyin'), ytdlp],
  snackvideo: [btchCall('snackvideo'), ytdlp],
  other: [ytdlp],
};

// Netlify function mati di 10 detik, jadi tiap sumber dikasih 7 detik biar sempat pindah ke sumber cadangan
const PROV_TIMEOUT = (process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME) ? 7000 : 45000;
const cache = new Map();
async function resolveUrl(url) {
  const hit = cache.get(url); if (hit && hit.exp > Date.now()) return hit.data;
  const platform = detect(url); const errors = [];
  for (const prov of CHAIN[platform] || CHAIN.other) {
    try {
      const data = await withTimeout(prov(url, platform), PROV_TIMEOUT, prov.name || 'provider');
      if (data.items.length) { cache.set(url, { data, exp: Date.now() + CACHE_TTL }); return data; }
      errors.push((prov.name || 'provider') + ': kosong');
    } catch (e) { errors.push(e.message); }
  }
  const err = new Error('Semua sumber gagal untuk link ini.'); err.details = errors; err.platform = platform; throw err;
}
function sweep() { const now = Date.now(); for (const [k, v] of cache) if (v.exp < now) cache.delete(k); }


// Resolve + tempel link unduh bertanda tangan. downloadBase = prefix path endpoint unduh.
async function resolveForClient(input) {
  const url = extractUrl(input);
  if (!url) { const e = new Error('Link tidak valid. Tempel link lengkap yang diawali https://'); e.status = 400; throw e; }
  sweep();
  const data = await resolveUrl(url);
  const base = slug(data.title || data.platform);
  const items = data.items.map((it, i) => ({
    ...it,
    download: '/api/download?t=' + sign({ u: it.url, n: `${base}_${it.quality || it.type}${data.items.length > 1 ? '_' + (i + 1) : ''}.${it.ext || 'bin'}`, p: data.platform, exp: Date.now() + TOKEN_TTL }),
  }));
  return { ok: true, source: url, ...data, items };
}

function health() {
  return { ok: true, version: '2.7.0', providers: { extra: EXTRA, tikwm: true, ytdlp: !!YTDLP, ytdlpCookies: !!YTDLP && fs.existsSync(COOKIES), btch: !!btch } };
}

// Dipakai Netlify buat nambah provider dari modul ESM (misal YouTube tanpa yt-dlp).
// fn(url) -> { meta, items, provider }
const EXTRA = [];
function addProvider(platform, fn, name, opt = {}) {
  const wrapped = async (url) => { const r = await fn(url, platform); return makeResult(platform, r.meta || {}, r.items || [], r.provider || name); };
  Object.defineProperty(wrapped, 'name', { value: name });
  const list = (CHAIN[platform] ||= []);
  if (opt.last) list.push(wrapped); else list.unshift(wrapped);
  EXTRA.push(name);
}
// platform baru (dicek duluan sebelum yang lama, biar github/terabox gak jatuh ke "other")
function addPlatforms(list) { for (const x of list.slice().reverse()) if (!PLATFORMS.some(p => p[0] === x[0])) PLATFORMS.unshift(x); }

module.exports = { addProvider, addPlatforms, resolveForClient, resolveUrl, verify, sign, detect, extractUrl, harvest, health, UA };

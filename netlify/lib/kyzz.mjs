// Sumber cadangan + platform baru lewat API Kyzz (api.kyzzz.xyz). Key dari env KYZZ_APIKEY, gak pernah ke browser.
import core from '../../server/core.js';
import { youtubeNetlify } from './youtube.mjs';
const BASE = 'https://api.kyzzz.xyz/api/';
const KEY = () => process.env.KYZZ_APIKEY || '';

async function kget(path, params, ms = 7000) {
  if (!KEY()) throw new Error('kyzz: KYZZ_APIKEY belum diset');
  const u = new URL(BASE + path); for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { 'x-api-key': KEY() }, signal: AbortSignal.timeout(ms) });
  const j = await r.json().catch(() => null);
  if (!j || j.status === false) throw new Error('kyzz: ' + String(j?.error || j?.message || r.status).slice(0, 120));
  delete j.creator; return j;
}

// endpoint downloader Kyzz per platform
const DL = {
  tiktok: 'download/tiktok', instagram: 'download/instagram', facebook: 'download/facebook', pinterest: 'download/pinterest',
  capcut: 'download/capcut', douyin: 'download/douyin', soundcloud: 'download/soundcloud', mediafire: 'download/mediafire',
  spotify: 'music/spotify/download', terabox: 'download/terabox', likee: 'download/likee', rednote: 'download/rednote',
  sfile: 'download/sfile', pixeldrain: 'download/pixeldrain', krakenfiles: 'download/krakenfiles', github: 'download/github',
};
export const NEW_PLATFORMS = [
  ['terabox', /terabox|1024tera|teraboxapp|terasharelink|4funbox|mirrobox|nephobox/i],
  ['likee', /likee\.(video|com)|l\.likee/i],
  ['rednote', /xiaohongshu\.com|xhslink\.com|rednote/i],
  ['sfile', /sfile\.(mobi|co)/i],
  ['pixeldrain', /pixeldrain\.(com|net)/i],
  ['krakenfiles', /krakenfiles\.com/i],
  ['github', /github\.com/i],
];

function kyzzDl(platform) {
  return async (url) => {
    const j = await kget(DL[platform], platform === 'github' ? { repo: url } : { url });
    const h = core.harvest(j, platform, 'kyzz');
    return { meta: h.meta || {}, items: h.items || [], provider: 'kyzz' };
  };
}

// YouTube: audio lewat YT Music (Kyzz). Video dari Kyzz lagi diblok YouTube, jadi ini cadangan terakhir.
function ytId(url) { const m = String(url).match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/); return m && m[1]; }
async function kyzzYoutube(url) {
  const id = ytId(url); if (!id) throw new Error('kyzz-yt: ID video gak kebaca');
  const [j, info] = await Promise.all([kget('music/ytmusic/stream', { id }),
    fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { signal: AbortSignal.timeout(4000) }).then(r => r.ok ? r.json() : {}).catch(() => ({}))]);
  const d = j.data || j.result || {};
  if (!d.url) throw new Error('kyzz-yt: ' + (d.error || 'kosong'));
  const ext = /webm/.test(d.mimeType || '') ? 'webm' : 'm4a';
  const size = d.contentLength ? (Number(d.contentLength) / 1048576).toFixed(1) + ' MB' : null;
  return { meta: { title: info.title || null, author: info.author_name || null, thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` }, provider: 'kyzz-ytmusic',
    items: [{ type: 'audio', label: 'Audio', quality: d.bitrate ? Math.round(d.bitrate / 1000) + 'kbps' : 'Audio', ext, url: d.url, size }] };
}

// GitHub: langsung zip repo dari codeload, gak perlu API
async function githubZip(url) {
  const m = String(url).match(/github\.com\/([\w.-]+)\/([\w.-]+)/i); if (!m) throw new Error('github: link repo gak kebaca');
  const [, owner, repo0] = m; const repo = repo0.replace(/\.git$/, '');
  return { meta: { title: `${owner}/${repo}`, author: owner, thumbnail: `https://opengraph.githubassets.com/1/${owner}/${repo}` }, provider: 'github',
    items: [{ type: 'file', label: 'Source code (ZIP)', quality: 'ZIP', ext: 'zip', url: `https://codeload.github.com/${owner}/${repo}/zip/HEAD`, size: null }] };
}

// YouTube: youtubei + Kyzz jalan barengan. Yang duluan berhasil dipakai, yang satunya dikasih 1.5 detik buat nambahin item.
const lim = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
async function youtubeBoth(url) {
  const tasks = [lim(youtubeNetlify(url), 7500), lim(kyzzYoutube(url), 7500)];
  const good = tasks.map(t => t.then(r => (r.items?.length ? r : Promise.reject(new Error('kosong')))));
  const first = await Promise.any(good).catch(e => { throw new Error('YouTube: ' + (e.errors || []).map(x => x.message).join(' | ')); });
  const extra = await Promise.race([Promise.allSettled(good), new Promise(r => setTimeout(() => r([]), 1500))]);
  const all = [first, ...extra.filter(x => x.status === 'fulfilled' && x.value !== first).map(x => x.value)];
  const items = []; const seen = new Set();
  for (const r of all) for (const it of r.items) { const k = it.type + it.quality; if (!seen.has(k)) { seen.add(k); items.push(it); } }
  const meta = { ...(all[1]?.meta || {}), ...Object.fromEntries(Object.entries(first.meta || {}).filter(([, v]) => v)) };
  return { meta, items, provider: all.map(r => r.provider).join('+') };
}

export function installKyzz() {
  if (core.__kyzzAdded) return; core.__kyzzAdded = true;
  core.addPlatforms(NEW_PLATFORMS);
  for (const p of Object.keys(DL)) if (p !== 'github') core.addProvider(p, kyzzDl(p), 'kyzz-' + p, { last: true });
  core.addProvider('github', githubZip, 'github');
  core.addProvider('youtube', youtubeBoth, 'youtubei+kyzz');
}

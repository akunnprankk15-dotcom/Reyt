// Dibuka di dalam index (iframe) -> sembunyiin header sendiri. Dibuka langsung -> pindah ke index#tools biar musik nyala & ada dock.
const EMBED = window.top !== window.self;
if (!EMBED && !/[?&]solo=1/.test(location.search)) location.replace('./#tools');
if (EMBED) { document.documentElement.classList.add('embed'); addEventListener('click', e => { const a = e.target.closest('a[data-dl]'); if (!a) return; e.preventDefault(); parent.postMessage({ yuuzi: 'dl', url: a.dataset.dl }, location.origin); }); }
// Halaman FITUR. Semua request lewat server YUMI (/api/tools/ticket -> /api/tool), API key Kyzz gak pernah ada di browser.
import { ready } from './firebase.js';

const $ = (s, r = document) => r.querySelector(s);
const decodeEnt = s => { const t = document.createElement('textarea'); t.innerHTML = String(s || ''); return t.value; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const C = window.YUMI_CONFIG || {};
const API = (C.apiBase || '').replace(/\/$/, '');

// type: text | area | select | file ; out: image | video | text | stickers | shot
export const TOOLS = [
  { id: 'brat', cat: 'STIKER', name: 'Brat', desc: 'Teks jadi stiker gaya brat. Simpen, terus kirim ke WA.', out: 'image',
    fields: [{ n: 'text', t: 'area', label: 'Teks', max: 120, req: true, ph: 'gw lagi males' }, { n: 'theme', t: 'select', label: 'Warna', opts: [['white', 'Putih'], ['green', 'Hijau'], ['black', 'Hitam'], ['pink', 'Pink']] }] },
  { id: 'bratvid', cat: 'STIKER', name: 'Brat Video', desc: 'Brat yang muncul kata per kata (MP4).', out: 'video',
    fields: [{ n: 'text', t: 'area', label: 'Teks', max: 80, req: true, ph: 'halo semua apa kabar' }, { n: 'theme', t: 'select', label: 'Warna', opts: [['white', 'Putih'], ['green', 'Hijau'], ['black', 'Hitam'], ['pink', 'Pink']] }] },
  { id: 'smeme', cat: 'STIKER', name: 'Stiker Meme', desc: 'Foto lu + teks atas/bawah, jadi stiker WEBP.', out: 'image',
    fields: [{ n: 'file', t: 'file', label: 'Foto', accept: 'image/*', req: true }, { n: 'text1', t: 'text', label: 'Teks atas', max: 60 }, { n: 'text2', t: 'text', label: 'Teks bawah', max: 60 }] },
  { id: 'qc', cat: 'STIKER', name: 'Quote Chat', desc: 'Bubble chat kayak di Telegram, buat stiker.', out: 'image',
    fields: [{ n: 'text', t: 'area', label: 'Isi chat', max: 300, req: true }, { n: 'name', t: 'text', label: 'Nama', max: 30, ph: 'Yuumi' }, { n: 'file', t: 'file', label: 'Foto profil (opsional)', accept: 'image/*' }] },
  { id: 'stickers', cat: 'STIKER', name: 'Cari Stiker Pack', desc: 'Cari pack stiker LINE, ada link buat dibuka.', out: 'stickers',
    fields: [{ n: 'q', t: 'text', label: 'Kata kunci', max: 50, req: true, ph: 'kucing' }] },

  { id: 'chat', cat: 'AI', name: 'AI Chat', desc: 'Tanya apa aja. Jawaban AI bisa salah, cek lagi yang penting.', out: 'text',
    fields: [{ n: 'model', t: 'select', label: 'Model', opts: [['chatgpt', 'ChatGPT'], ['gemini', 'Gemini'], ['claude', 'Claude'], ['deepseek', 'DeepSeek'], ['qwen', 'Qwen']] }, { n: 'prompt', t: 'area', label: 'Pertanyaan', max: 1500, req: true }] },
  { id: 'summarize', cat: 'AI', name: 'Ringkas Teks', desc: 'Tempel teks panjang, dapet ringkasannya.', out: 'text',
    fields: [{ n: 'text', t: 'area', label: 'Teks', max: 1800, req: true }] },
  { id: 'humanize', cat: 'AI', name: 'Parafrase', desc: 'Tulis ulang teks biar gak kaku.', out: 'text',
    fields: [{ n: 'text', t: 'area', label: 'Teks', max: 1500, req: true }] },
  { id: 'text2img', cat: 'AI', name: 'Teks ke Gambar', desc: 'Tulis deskripsi, AI bikinin gambarnya.', out: 'image',
    fields: [{ n: 'prompt', t: 'area', label: 'Deskripsi', max: 400, req: true, ph: 'kucing oren pakai helm, gaya poster' }, { n: 'ratio', t: 'select', label: 'Rasio', opts: [['1:1', '1:1'], ['9:16', '9:16 (story)'], ['16:9', '16:9']] }] },

  { id: 'removebg', cat: 'FOTO', name: 'Hapus Background', desc: 'Background foto dibuang, jadi PNG transparan.', out: 'image',
    fields: [{ n: 'file', t: 'file', label: 'Foto (maks 5 MB)', accept: 'image/*', req: true }] },
  { id: 'ocr', cat: 'FOTO', name: 'Ambil Teks dari Foto', desc: 'Foto berisi tulisan, dapet teksnya.', out: 'text',
    fields: [{ n: 'file', t: 'file', label: 'Foto', accept: 'image/*', req: true }] },

  { id: 'qrcode', cat: 'ALAT', name: 'Bikin QR', desc: 'Link atau teks jadi QR code.', out: 'image',
    fields: [{ n: 'text', t: 'text', label: 'Isi QR', max: 500, req: true, ph: 'https://…' }] },
  { id: 'ssweb', cat: 'ALAT', name: 'Screenshot Web', desc: 'Foto layar sebuah website.', out: 'shot',
    fields: [{ n: 'url', t: 'text', label: 'Link web', max: 500, req: true, ph: 'https://example.com' }, { n: 'device', t: 'select', label: 'Layar', opts: [['desktop', 'Laptop'], ['mobile', 'HP']] }] },
  // ---- v2.6: CARI (gratis, gak motong jatah) ----
  { id: 'yts', cat: 'CARI', free: true, name: 'Cari YouTube', desc: 'Cari video YouTube, langsung download dari hasilnya.', out: 'list',
    fields: [{ n: 'q', t: 'text', label: 'Judul / kata kunci', max: 100, req: true, ph: 'lathi weird genius' }],
    map: d => (d?.results || []).filter(v => v.id && v.title).slice(0, 15).map(v => ({ title: v.title, sub: [v.channel?.name || v.author?.name, v.duration?.timestamp || v.timestamp, v.views ? Number(v.views).toLocaleString('id-ID') + ' x tonton' : ''].filter(Boolean).join(' · '), img: v.thumbnail || v.image || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`, link: 'https://www.youtube.com/watch?v=' + v.id, dl: 'https://youtu.be/' + v.id })) },
  { id: 'ttsearch', cat: 'CARI', free: true, name: 'Cari TikTok', desc: 'Cari video TikTok pakai kata kunci, download tanpa WM.', out: 'list',
    fields: [{ n: 'query', t: 'text', label: 'Kata kunci', max: 80, req: true, ph: 'kucing lucu' }],
    pre: q => q.set('count', '12'),
    map: d => (d?.videos || []).map(v => ({ title: v.title || '(tanpa caption)', sub: ['@' + (v.author?.username || '?'), v.duration, v.stats?.plays ? Number(v.stats.plays).toLocaleString('id-ID') + ' x tonton' : ''].filter(Boolean).join(' · '), img: v.cover || v.thumbnail, link: v.tiktok_url, dl: v.tiktok_url })) },
  { id: 'pinsearch', cat: 'CARI', free: true, name: 'Cari Pinterest', desc: 'Cari gambar Pinterest resolusi original.', out: 'gallery',
    fields: [{ n: 'q', t: 'text', label: 'Kata kunci', max: 80, req: true, ph: 'wallpaper anime aesthetic' }],
    map: d => (d?.result || []).filter(v => v.image).map(v => ({ img: v.image, title: v.title || v.pinner || '' })) },
  { id: 'spotsearch', cat: 'CARI', free: true, name: 'Cari Spotify', desc: 'Cari lagu Spotify, terus download MP3-nya.', out: 'list',
    fields: [{ n: 'query', t: 'text', label: 'Judul lagu', max: 80, req: true, ph: 'lathi' }],
    map: d => { const r = d?.result || {}; const list = [...(r.top_results || []), ...(r.tracks || [])]; const seen = new Set();
      return list.filter(v => v.url && /track/.test(v.url) && !seen.has(v.url) && seen.add(v.url)).slice(0, 15).map(v => ({ title: v.name, sub: [v.artists?.map?.(a => a.name).join(', ') || v.artist, v.type].filter(Boolean).join(' · '), img: v.images?.[0]?.url || v.image, link: v.url, dl: v.url })); } },
  { id: 'lirik', cat: 'CARI', free: true, name: 'Lirik Lagu', desc: 'Cari lirik lagu lengkap.', out: 'text',
    fields: [{ n: 'query', t: 'text', label: 'Judul lagu', max: 80, req: true, ph: 'lathi' }],
    fmt: d => { const x = (d?.result || []).find(v => v.plainLyrics) || (d?.result || [])[0]; return x ? `${x.trackName || x.name} — ${x.artistName || ''}\n\n${x.plainLyrics || '(lirik gak ada, mungkin instrumental)'}` : ''; } },
  { id: 'chord', cat: 'CARI', free: true, name: 'Chord Gitar', desc: 'Kunci gitar lagu Indonesia & barat.', out: 'text', mono: true,
    fields: [{ n: 'query', t: 'text', label: 'Judul lagu', max: 80, req: true, ph: 'satu hari sempurna' }],
    fmt: d => d?.chords ? `${d.title || ''}\n\n${d.chords}` : '' },
  { id: 'resep', cat: 'CARI', free: true, name: 'Resep Masakan', desc: 'Cari resep dari Cookpad, lengkap sama bahannya.', out: 'list',
    fields: [{ n: 'query', t: 'text', label: 'Mau masak apa', max: 60, req: true, ph: 'nasi goreng' }],
    map: d => (d?.result?.recipes || []).slice(0, 12).map(v => ({ title: v.title, sub: [v.time, v.servings, (v.ingredients || []).slice(0, 4).join(', ')].filter(Boolean).join(' · '), img: v.image, link: v.url })) },
  { id: 'kbbi', cat: 'CARI', free: true, name: 'KBBI', desc: 'Arti kata dari Kamus Besar Bahasa Indonesia.', out: 'text',
    fields: [{ n: 'query', t: 'text', label: 'Kata', max: 40, req: true, ph: 'rumah' }],
    fmt: d => (d?.entries || []).slice(0, 6).map(e => `• ${e.word}\n${decodeEnt(e.definition || e.arti || '')}`).join('\n\n') },

  // ---- v2.6: INFO (gratis) ----
  { id: 'cuaca', cat: 'INFO', free: true, name: 'Cuaca', desc: 'Prakiraan cuaca BMKG per kota.', out: 'text',
    fields: [{ n: 'kota', t: 'text', label: 'Kota / kecamatan', max: 40, req: true, ph: 'mataram' }],
    fmt: d => { const r = d?.result || {}; const w = (r.weather || [])[0]; if (!w) return ''; const l = w.lokasi || {};
      const rows = (w.cuaca || []).flat().slice(0, 8).map(c => `${String(c.local_datetime || c.datetime || '').replace(/:00(\s|$).*/, '').slice(-11)}  ${c.t}°C  ${c.weather_desc}  (lembap ${c.hu}%)`);
      return `${l.desa || ''}, ${l.kecamatan || ''}, ${l.kotkab || ''}, ${l.provinsi || ''}\n\n${rows.join('\n')}\n\nSumber: BMKG. Kalau lokasinya salah, ketik nama kecamatan yang lebih spesifik.`; } },
  { id: 'gempa', cat: 'INFO', free: true, name: 'Gempa Terkini', desc: 'Info gempa terbaru dari BMKG.', out: 'text', nofields: true,
    fields: [],
    fmt: d => { const g = d?.result?.auto?.Infogempa?.gempa; return g ? `${g.Tanggal}, ${g.Jam}\nMagnitudo ${g.Magnitude}, kedalaman ${g.Kedalaman}\n${g.Wilayah}\n${g.Potensi || ''}${g.Dirasakan ? '\nDirasakan: ' + g.Dirasakan : ''}` : ''; },
    img: d => d?.result?.auto?.Infogempa?.gempa?.downloadShakemap },
  { id: 'kurs', cat: 'INFO', free: true, name: 'Kurs Mata Uang', desc: 'Cek kurs, misal USD ke IDR.', out: 'text',
    fields: [{ n: 'amount', t: 'text', label: 'Jumlah', max: 15, req: true, ph: '1' }, { n: 'from', t: 'select', label: 'Dari', opts: [['USD', 'USD'], ['IDR', 'IDR'], ['MYR', 'MYR'], ['SGD', 'SGD'], ['JPY', 'JPY'], ['KRW', 'KRW'], ['EUR', 'EUR'], ['SAR', 'SAR']] }, { n: 'to', t: 'select', label: 'Ke', opts: [['IDR', 'IDR'], ['USD', 'USD'], ['MYR', 'MYR'], ['SGD', 'SGD'], ['JPY', 'JPY'], ['KRW', 'KRW'], ['EUR', 'EUR'], ['SAR', 'SAR']] }],
    fmt: d => d?.rate ? `${d.amount} ${d.from} = ${Number(d.result).toLocaleString('id-ID', { maximumFractionDigits: 2 })} ${d.to}\n\nKurs 1 ${d.from} = ${Number(d.rate).toLocaleString('id-ID', { maximumFractionDigits: 4 })} ${d.to}${d.lastUpdated ? '\nUpdate: ' + d.lastUpdated : ''}` : '' },
  { id: 'zodiak', cat: 'INFO', free: true, name: 'Zodiak', desc: 'Zodiak dan sifat dari tanggal lahir.', out: 'text',
    fields: [{ n: 'tanggal', t: 'text', label: 'Tanggal-bulan lahir', max: 10, req: true, ph: '12-12' }],
    fmt: d => { const r = d?.result; return r ? `${r.zodiak} (elemen ${r.element}, planet ${r.planet})\n\nSifat: ${(r.sifat || []).join(', ')}\nKelemahan: ${(r.kelemahan || []).join(', ')}` : ''; } },

  // ---- v2.6: ALAT tambahan ----
  { id: 'tts', cat: 'ALAT', name: 'Teks ke Suara', desc: 'Teks dibacain suara Indonesia (MP3).', out: 'audio',
    fields: [{ n: 'text', t: 'area', label: 'Teks', max: 300, req: true, ph: 'halo semua, selamat datang' }] },
  { id: 'shortlink', cat: 'ALAT', free: true, name: 'Pendekin Link', desc: 'Link panjang jadi pendek (TinyURL).', out: 'text',
    fields: [{ n: 'url', t: 'text', label: 'Link', max: 800, req: true, ph: 'https://…' }],
    fmt: d => d?.shortUrl || '' },
  { id: 'compress', cat: 'FOTO', name: 'Kecilin Ukuran Foto', desc: 'Foto dikompres biar ringan dikirim.', out: 'image',
    fields: [{ n: 'file', t: 'file', label: 'Foto (maks 5 MB)', accept: 'image/*', req: true }] },
  { id: 'nokia', cat: 'STIKER', name: 'Chat Nokia', desc: 'Pesan gaya layar HP Nokia jadul.', out: 'image',
    fields: [{ n: 'message', t: 'area', label: 'Pesan', max: 160, req: true, ph: 'lagi apa?' }, { n: 'sender', t: 'text', label: 'Pengirim', max: 20, ph: 'Doi' }] },

  // ---- v2.6: GAME (gratis) ----
  ...[['tebakgambar', 'Tebak Gambar', 'Tebak maksud gambarnya.'], ['asahotak', 'Asah Otak', 'Pertanyaan pengetahuan umum.'], ['caklontong', 'Cak Lontong', 'Jawabannya nyeleneh, siap-siap kesel.'], ['tebakkata', 'Tebak Kata', 'Tebak kata dari petunjuk.'], ['siapakahaku', 'Siapakah Aku', 'Tebak dari ciri-cirinya.']]
    .map(([id, name, desc]) => ({ id, cat: 'GAME', free: true, name, desc, out: 'game', fields: [] })),
];

let A, SITE = {}, current = null, busy = false, lastBlob = null;

function toast(msg, type = 'ok', ms = 2600) {
  const t = document.createElement('div'); t.className = 'toast ' + type; t.textContent = msg; $('#toasts').append(t);
  setTimeout(() => t.remove(), ms);
}
const offList = () => (SITE.tools?.off || []);
const visible = () => TOOLS.filter(t => !offList().includes(t.id) || A?.profile?.role === 'admin');

function renderCats() {
  const groups = {}; visible().forEach(t => (groups[t.cat] ||= []).push(t));
  $('#toolCats').innerHTML = Object.entries(groups).map(([cat, list]) => `
    <h2 class="sec-title">${esc(cat)}</h2>
    <div class="tool-grid">${list.map(t => `<button class="tool-tile" data-tool="${t.id}"><b>${esc(t.name)}${t.free ? ' <em class="free-tag">GRATIS</em>' : ''}</b><span>${esc(t.desc)}</span></button>`).join('')}</div>`).join('')
    || '<p class="hint">Semua fitur lagi dimatiin admin.</p>';
}

function field(f) {
  const id = 'f_' + f.n, lab = `<label class="label" for="${id}">${esc(f.label)}${f.req ? '' : ''}</label>`;
  if (f.t === 'area') return `<div class="tf">${lab}<textarea id="${id}" name="${f.n}" maxlength="${f.max || 500}" rows="4" placeholder="${esc(f.ph || '')}" ${f.req ? 'required' : ''}></textarea></div>`;
  if (f.t === 'select') return `<div class="tf">${lab}<select id="${id}" name="${f.n}">${f.opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select></div>`;
  if (f.t === 'file') return `<div class="tf">${lab}<input id="${id}" name="${f.n}" type="file" accept="${f.accept || '*/*'}" ${f.req ? 'required' : ''} /></div>`;
  return `<div class="tf">${lab}<input id="${id}" name="${f.n}" type="text" maxlength="${f.max || 200}" placeholder="${esc(f.ph || '')}" ${f.req ? 'required' : ''} /></div>`;
}

function openTool(id) {
  current = TOOLS.find(t => t.id === id); if (!current) return;
  $('#tpCat').textContent = '// ' + current.cat; $('#tpTitle').textContent = current.name; $('#tpDesc').textContent = current.desc;
  $('#tpForm').innerHTML = current.fields.map(field).join('') + `<button class="btn btn-yellow" type="submit" id="tpRun">${current.out === 'game' ? 'KASIH SOAL →' : current.fields.length ? 'JALANIN →' : 'LIHAT →'}</button>`;
  $('#tpOut').innerHTML = ''; $('#toolPanel').classList.remove('hidden');
  $('#toolPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  history.replaceState(null, '', '#' + id);
}

async function authHeader() { const t = await A?.token?.(); return t ? { Authorization: 'Bearer ' + t } : {}; }

async function loadQuota() {
  const chip = $('#toolQuota');
  if (!A?.user) { chip.querySelector('span').textContent = 'BELUM LOGIN'; chip.className = 'status-chip off'; return; }
  try {
    const r = await fetch(API + '/api/tools/quota', { headers: await authHeader() }); const j = await r.json();
    if (!j.ok) throw new Error(j.message);
    setQuota(j);
  } catch (e) { chip.querySelector('span').textContent = 'JATAH: ?'; chip.className = 'status-chip partial'; }
}
function setQuota(j) {
  const chip = $('#toolQuota'); const unli = j.limit < 0;
  chip.querySelector('span').textContent = unli ? 'JATAH: UNLI' : `JATAH: ${Math.max(0, j.left)}/${j.limit}`;
  chip.className = 'status-chip ' + (unli || j.left > 0 ? 'on' : 'off');
  const prem = (SITE.premium?.role || 'premium');
  $('#premMini').classList.toggle('hidden', unli || A?.profile?.role === prem || SITE.premium?.enabled === false);
  $('#premMiniText').textContent = j.left <= 0 && !unli ? 'Jatah fitur hari ini habis. Premium dapet lebih banyak.' : 'Mau jatah fitur lebih banyak? Ambil Premium.';
}

function pickText(d) {
  if (!d) return '';
  for (const k of ['result', 'response', 'summary', 'answer', 'text', 'message', 'data', 'output']) {
    const v = d[k]; if (typeof v === 'string' && v.trim()) return v.trim();
    if (v && typeof v === 'object') { const x = pickText(v); if (x) return x; }
  }
  return '';
}

function showBlob(blob, kind) {
  if (lastBlob) URL.revokeObjectURL(lastBlob);
  lastBlob = URL.createObjectURL(blob);
  const ext = (blob.type.split('/')[1] || 'bin').replace('jpeg', 'jpg').replace(/[^a-z0-9]/g, '');
  const name = `yumi_${current.id}_${Date.now().toString(36)}.${ext}`;
  $('#tpOut').innerHTML = `${blob.type.startsWith('audio') || kind === 'audio' ? `<audio src="${lastBlob}" controls autoplay></audio>` : kind === 'video' || blob.type.startsWith('video') ? `<video src="${lastBlob}" controls playsinline loop autoplay muted></video>` : `<img src="${lastBlob}" alt="Hasil ${esc(current.name)}" />`}
    <div class="tool-actions"><a class="btn btn-green" href="${lastBlob}" download="${name}">SIMPAN</a>${navigator.share ? '<button class="btn btn-paper" type="button" id="tpShare">BAGIKAN</button>' : ''}</div>`;
  $('#tpShare')?.addEventListener('click', async () => { try { await navigator.share({ files: [new File([blob], name, { type: blob.type })] }); } catch {} });
}

function showText(txt, mono) {
  $('#tpOut').innerHTML = `<pre class="tool-text${mono ? ' mono' : ''}">${esc(txt)}</pre><div class="tool-actions"><button class="btn btn-paper" type="button" id="tpCopy">SALIN</button></div>`;
  $('#tpCopy').onclick = async () => { try { await navigator.clipboard.writeText(txt); toast('Disalin'); } catch { toast('Gagal nyalin', 'err'); } };
}

function showStickers(d) {
  const packs = d?.packs || [];
  $('#tpOut').innerHTML = packs.length ? `<div class="sticker-list">${packs.slice(0, 20).map(p => `
    <a class="sticker-pack" href="https://store.line.me/stickershop/product/${encodeURIComponent(p.slug)}" target="_blank" rel="noopener">
      ${p.thumbnail ? `<img src="${esc(p.thumbnail)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : '<i></i>'}
      <b>${esc(p.title)}</b><span>${esc(p.username || '')}</span></a>`).join('')}</div>` : '<p class="hint">Gak nemu pack. Coba kata lain, misal pakai bahasa Inggris.</p>';
}

function showList(items) {
  if (!items.length) return ($('#tpOut').innerHTML = '<p class="hint">Gak nemu hasil. Coba kata kunci lain.</p>');
  $('#tpOut').innerHTML = `<div class="res-list">${items.map(v => `
    <div class="res-item">${v.img ? `<img src="${esc(v.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : '<i></i>'}
      <div><b>${esc(v.title)}</b>${v.sub ? `<span>${esc(v.sub)}</span>` : ''}
        <div class="res-btns">${v.dl ? `<a class="btn btn-green btn-sm" data-dl="${esc(v.dl)}" href="index.html?url=${encodeURIComponent(v.dl)}">DOWNLOAD</a>` : ''}${v.link ? `<a class="btn btn-paper btn-sm" href="${esc(v.link)}" target="_blank" rel="noopener">BUKA</a>` : ''}</div></div></div>`).join('')}</div>`;
}
function showGallery(items) {
  if (!items.length) return ($('#tpOut').innerHTML = '<p class="hint">Gak nemu gambar. Coba kata lain.</p>');
  $('#tpOut').innerHTML = `<div class="gal">${items.slice(0, 24).map(v => `<a href="${esc(v.img)}" target="_blank" rel="noopener"><img src="${esc(v.img)}" alt="${esc(v.title)}" loading="lazy" referrerpolicy="no-referrer" /></a>`).join('')}</div><p class="hint">Ketuk gambar buat buka ukuran asli, terus tahan buat simpan.</p>`;
}
// game: ketik jawaban, cek otomatis (gak peka huruf besar & spasi), ada bantuan & nyerah, skor kesimpen di HP
const norm = x => String(x || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
function showGame(r) {
  const soal = r?.soal || r?.question || r?.pertanyaan; const img = r?.img || r?.image || r?.gambar; const ans = String(r?.jawaban || r?.answer || '').trim();
  if (!(soal || img) || !ans) throw new Error('Soal gak kebaca, coba SOAL LAIN.');
  const sk = 'yuuzi_skor_' + current.id; let score = Number(localStorage.getItem(sk) || 0); let tries = 0, done = false;
  const mask = ans.split('').map((c, i) => (/\s/.test(c) ? ' ' : i === 0 ? c.toUpperCase() : '_')).join('');
  $('#tpOut').innerHTML = `<div class="game">
    <div class="game-top"><span class="label">// SKOR LU: <b id="gScore">${score}</b></span><span class="label">${ans.replace(/\s/g, '').length} huruf</span></div>
    ${img ? `<img src="${esc(img)}" alt="Soal tebak gambar" referrerpolicy="no-referrer" />` : ''}${soal ? `<p class="game-q">${esc(soal)}</p>` : ''}
    <form class="game-form" id="gForm" autocomplete="off"><input id="gIn" type="text" maxlength="60" placeholder="Ketik jawaban lu…" aria-label="Jawaban" /><button class="btn btn-yellow" type="submit">JAWAB</button></form>
    <p class="hint" id="gMsg">Tebak dulu. Butuh bantuan? Klik BANTUAN.</p>
    <div class="tool-actions"><button class="btn btn-paper btn-sm" type="button" id="gHint">BANTUAN</button><button class="btn btn-paper btn-sm" type="button" id="gGive">NYERAH</button><button class="btn btn-green btn-sm" type="button" id="gNext">SOAL LAIN →</button></div>
    <div class="game-a hidden" id="gBox"><span class="label" id="gRes"></span><b>${esc(ans)}</b>${r.deskripsi ? `<p>${esc(r.deskripsi)}</p>` : ''}</div></div>`;
  const reveal = (win) => {
    done = true; $('#gRes').textContent = win ? '// BENER!' : '// JAWABANNYA'; $('#gBox').classList.remove('hidden');
    $('#gBox').classList.toggle('lose', !win); $('#gIn').disabled = true;
  };
  $('#gForm').onsubmit = (e) => {
    e.preventDefault(); if (done) return;
    const v = norm($('#gIn').value); if (!v) return;
    if (v === norm(ans)) { score += tries ? 1 : 2; localStorage.setItem(sk, score); $('#gScore').textContent = score; $('#gMsg').textContent = tries ? 'Bener! +1 poin.' : 'Bener langsung! +2 poin.'; reveal(true); }
    else { tries++; $('#gMsg').textContent = tries >= 3 ? `Salah ${tries}x. Coba BANTUAN atau NYERAH.` : 'Salah, coba lagi.'; $('#gIn').select(); }
  };
  $('#gHint').onclick = () => { if (!done) { tries = Math.max(tries, 1); $('#gMsg').textContent = 'Petunjuk: ' + mask; } };
  $('#gGive').onclick = () => { if (!done) { $('#gMsg').textContent = 'Yah nyerah. Gak dapet poin.'; reveal(false); } };
  $('#gNext').onclick = () => $('#tpForm').requestSubmit();
  $('#gIn').focus({ preventScroll: true });
}

async function run(e) {
  e.preventDefault(); if (busy || !current) return;
  if (!A?.user) { $('#loginNeed').classList.remove('hidden'); $('#loginNeed').scrollIntoView({ behavior: 'smooth' }); return toast('Login dulu ya', 'warn'); }
  const form = new FormData($('#tpForm'));
  const file = form.get('file');
  if (file && file.size > 5 * 1024 * 1024) return toast('File maksimal 5 MB', 'err');
  busy = true; const btn = $('#tpRun'); btn.disabled = true; btn.textContent = 'PROSES…';
  $('#tpOut').innerHTML = '<div class="loader"><b>Lagi dikerjain…</b><p class="hint">Bisa sampai 30 detik.</p></div>';
  try {
    const tr = await fetch(API + '/api/tools/ticket', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(await authHeader()) }, body: JSON.stringify({ tool: current.id }) });
    const tj = await tr.json();
    if (!tj.ok) throw new Error(tj.message || 'Gagal');
    setQuota(tj);
    const q = new URLSearchParams({ t: tj.ticket });
    let res;
    const hasFile = current.fields.some(f => f.t === 'file');
    if (hasFile) {
      const body = new FormData();
      for (const [k, v] of form.entries()) if (k === 'file' ? v && v.size : v) body.set(k, v);
      res = await fetch(API + '/api/tool?' + q, { method: 'POST', body });
    } else {
      for (const [k, v] of form.entries()) if (v) q.set(k, v);
      current.pre?.(q);
      res = await fetch(API + '/api/tool?' + q);
    }
    const type = res.headers.get('content-type') || '';
    if (type.includes('json')) {
      const j = await res.json();
      if (!j.ok) throw new Error(j.message || 'Gagal diproses');
      if (current.out === 'stickers') showStickers(j.data);
      else if (current.out === 'list') showList(current.map(j.data));
      else if (current.out === 'gallery') showGallery(current.map(j.data));
      else if (current.out === 'game') showGame(j.data?.result);
      else if (current.fmt) { const txt = current.fmt(j.data); if (!txt) throw new Error('Gak nemu hasilnya. Coba kata lain.'); showText(txt, current.mono); const im = current.img?.(j.data); if (im) $('#tpOut').insertAdjacentHTML('afterbegin', `<img src="${esc(im)}" alt="" referrerpolicy="no-referrer" />`); }
      else if (current.out === 'shot') {
        const u = j.data?.result?.screenshot_url || j.data?.screenshot_url;
        if (!u) throw new Error('Screenshot gak kebaca');
        $('#tpOut').innerHTML = `<img src="${esc(u)}" alt="Screenshot" /><div class="tool-actions"><a class="btn btn-green" href="${esc(u)}" target="_blank" rel="noopener">BUKA / SIMPAN</a></div>`;
      } else { const txt = pickText(j.data); if (!txt) throw new Error('Hasilnya kosong. Coba lagi.'); showText(txt); }
    } else {
      if (!res.ok) throw new Error('Server fitur error (' + res.status + ')');
      showBlob(await res.blob(), current.out);
    }
  } catch (err) {
    $('#tpOut').innerHTML = `<div class="errbox"><b>Gagal.</b><p>${esc(err.message || err)}</p></div>`;
  }
  busy = false; btn.disabled = false; btn.textContent = 'JALANIN →';
}

(async () => {
  renderCats();
  $('#toolCats').addEventListener('click', e => { const b = e.target.closest('[data-tool]'); if (b) openTool(b.dataset.tool); });
  $('#tpClose').onclick = () => { $('#toolPanel').classList.add('hidden'); history.replaceState(null, '', location.pathname); };
  $('#tpForm').addEventListener('submit', run);
  $('#toolLogin').onclick = async () => { try { await A.login(); } catch (e) { toast(e.message, 'err'); } };
  window.addEventListener('yumi:site', e => { SITE = e.detail || {}; if (SITE.siteName) $('#brandName').textContent = SITE.siteName; renderCats(); });
  window.addEventListener('yumi:login', () => { $('#loginNeed').classList.add('hidden'); loadQuota(); renderCats(); });
  window.addEventListener('yumi:logout', () => { $('#loginNeed').classList.remove('hidden'); loadQuota(); });
  A = await ready; SITE = A.site || SITE;
  const owner = () => !!(A.user?.email && A.helpers?.isAdminEmail?.(A.user.email));
  if ((SITE.maintenance || C.maintenance) && !owner()) { document.querySelector('.tools-main').innerHTML = '<div class="card"><span class="label">// STATUS</span><h2>Lagi dibenerin.</h2><p>Web lagi maintenance. Balik lagi nanti ya, Boss.</p></div>'; return; }
  if (SITE.tools?.enabled === false && A.profile?.role !== 'admin') { $('#toolCats').innerHTML = '<p class="hint">Halaman Fitur lagi dimatiin admin. Balik lagi nanti.</p>'; }
  else renderCats();
  $('#loginNeed').classList.toggle('hidden', !!A.user || !A.enabled);
  if (!A.enabled) $('#toolsLead').textContent = 'Fitur butuh login Google, tapi login belum diaktifin di web ini.';
  loadQuota();
  const h = location.hash.slice(1); if (h && TOOLS.some(t => t.id === h)) openTool(h);
})();

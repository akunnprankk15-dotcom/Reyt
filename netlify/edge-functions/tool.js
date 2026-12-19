// Netlify Edge Function: /api/tool?t=TIKET&...  (GET / POST multipart)
// Nerusin request ke API Kyzz pakai KYZZ_APIKEY (cuma ada di env Netlify, gak pernah ke browser).
// Tiket dibikin /api/tools/ticket (Netlify Function) setelah login & jatah dicek. Masa berlaku 2 menit.

const BASE = 'https://api.kyzzz.xyz/api/';
// id: [method, path, field yang boleh diterusin, field file]
export const TOOLS = {
  chat:      ['GET', 'ai/{model}', ['prompt'], null],
  summarize: ['GET', 'ai/summarize', ['text'], null],
  humanize:  ['GET', 'ai/humanize-text', ['text'], null],
  text2img:  ['GET', 'ai-image/text2img2', ['prompt', 'ratio'], null],
  removebg:  ['POST', 'tools/remove-bg', [], 'file'],
  ocr:       ['POST', 'tools/ocr', ['lang'], 'image'],
  brat:      ['GET', 'maker/brat', ['text', 'theme'], null],
  bratvid:   ['GET', 'maker/bratvid', ['text', 'theme'], null],
  smeme:     ['POST', 'maker/smeme', ['text1', 'text2'], 'media'],
  qc:        ['POST', 'maker/qc', ['text', 'name'], 'media'],
  stickers:  ['GET', 'search/sticker-pack', ['q', 'page'], null],
  qrcode:    ['GET', 'tools/qrcode', ['text'], null],
  ssweb:     ['GET', 'tools/ssweb', ['url', 'device'], null],
  // v2.6
  yts:        ['GET', 'search/yts', ['q'], null],
  ttsearch:   ['GET', 'search/tiktok', ['query', 'count'], null],
  pinsearch:  ['GET', 'search/pinterest-v2', ['q'], null],
  spotsearch: ['GET', 'music/spotify/search', ['query'], null],
  lirik:      ['GET', 'search/lirik', ['query'], null],
  chord:      ['GET', 'search/chord', ['query'], null],
  resep:      ['GET', 'search/resep', ['query'], null],
  kbbi:       ['GET', 'search/kbbi', ['query'], null],
  cuaca:      ['GET', 'news/cuaca', ['kota'], null],
  gempa:      ['GET', 'news/gempa', [], null],
  kurs:       ['GET', 'tools/kurs', ['from', 'to', 'amount'], null],
  shortlink:  ['GET', 'tools/shortlink', ['url'], null],
  zodiak:     ['GET', 'primbon/zodiak', ['tanggal'], null],
  tts:        ['GET', 'audio/tts-id', ['text', 'voice'], null],
  nokia:      ['GET', 'canvas/quote-nokia', ['message', 'sender'], null],
  compress:   ['POST', 'tools/compress-image', [], 'image'],
  tebakgambar:['GET', 'game/tebakgambar', [], null],
  asahotak:   ['GET', 'game/asahotak', [], null],
  caklontong: ['GET', 'game/caklontong', [], null],
  tebakkata:  ['GET', 'game/tebakkata', [], null],
  siapakahaku:['GET', 'game/siapakahaku', [], null],
};
const MODELS = ['chatgpt', 'gemini', 'claude', 'deepseek', 'qwen'];
const MAX_FILE = 5 * 1024 * 1024;

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0)));
async function verify(token, secret) {
  const [body, mac] = String(token || '').split('.');
  if (!body || !mac || !secret) return null;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const good = b64url(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))).slice(0, 32);
  if (good.length !== mac.length) return null;
  let diff = 0; for (let i = 0; i < good.length; i++) diff |= good.charCodeAt(i) ^ mac.charCodeAt(i);
  if (diff) return null;
  try { const p = JSON.parse(fromB64url(body)); return p.exp > Date.now() && p.k === 'tool' ? p : null; } catch { return null; }
}
const cors = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...cors } });
const clean = (v, n = 2000) => String(v ?? '').slice(0, n);

export default async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'access-control-allow-headers': 'content-type' } });
  const secret = Netlify.env.get('YUMI_SECRET'); const apikey = Netlify.env.get('KYZZ_APIKEY');
  if (!secret || !apikey) return json({ ok: false, message: 'Server belum disetel (YUMI_SECRET / KYZZ_APIKEY).' }, 500);
  const u = new URL(req.url);
  const p = await verify(u.searchParams.get('t'), secret);
  if (!p) return json({ ok: false, message: 'Tiket fitur kedaluwarsa. Klik jalanin lagi.' }, 403);
  const def = TOOLS[p.tool]; if (!def) return json({ ok: false, message: 'Fitur gak dikenal.' }, 400);
  const [method, path0, fields, fileField] = def;

  let path = path0;
  if (path.includes('{model}')) { const m = u.searchParams.get('model'); path = path.replace('{model}', MODELS.includes(m) ? m : 'chatgpt'); }
  const target = new URL(BASE + path);
  target.searchParams.set('apikey', apikey);

  let init = { method, signal: AbortSignal.timeout(38000) };
  if (method === 'GET') {
    for (const f of fields) { const v = u.searchParams.get(f); if (v) target.searchParams.set(f, clean(v)); }
  } else {
    let form; try { form = await req.formData(); } catch { return json({ ok: false, message: 'Upload rusak. Pilih file lagi.' }, 400); }
    const out = new FormData();
    for (const f of fields) { const v = form.get(f); if (typeof v === 'string' && v) out.set(f, clean(v)); }
    const file = form.get('file');
    if (file && typeof file !== 'string') {
      if (file.size > MAX_FILE) return json({ ok: false, message: 'File kegedean, maksimal 5 MB.' }, 413);
      out.set(fileField, file, file.name || 'upload');
    } else if (p.tool !== 'qc') return json({ ok: false, message: 'Pilih file dulu.' }, 400);
    init.body = out;
  }

  let up;
  try { up = await fetch(target, init); }
  catch (e) { return json({ ok: false, message: e.name === 'TimeoutError' ? 'Server fitur kelamaan (lebih dari 38 detik). Coba lagi bentar.' : 'Server fitur gak bisa dihubungi.' }, 504); }
  const type = up.headers.get('content-type') || 'application/octet-stream';
  if (type.includes('json') || type.startsWith('text/')) {
    const txt = await up.text(); let data; try { data = JSON.parse(txt); } catch { data = { status: up.ok, result: txt }; }
    if (data && typeof data === 'object') delete data.creator;
    const ok = up.ok && data?.status !== false;
    return json({ ok, data, message: ok ? undefined : clean(data?.error || data?.message || 'Gagal diproses.', 200).replace(/Command failed:[\s\S]*/, 'Server sumber lagi error.') }, ok ? 200 : 502);
  }
  if (!up.ok) return json({ ok: false, message: 'Server fitur error (' + up.status + ').' }, 502);
  return new Response(up.body, { status: 200, headers: { 'content-type': type, ...cors } });
};

export const config = { path: '/api/tool' };

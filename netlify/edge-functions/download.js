// Netlify Edge Function: GET /api/download?t=TOKEN
// Edge (bukan Function biasa) karena bisa streaming file besar tanpa batas 6/20 MB.
// Token dibuat & ditandatangani di server/core.js pakai YUMI_SECRET yang sama.

const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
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
  try { const p = JSON.parse(fromB64url(body)); return p.exp > Date.now() ? p : null; } catch { return null; }
}

const json = (o, status) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });

export default async (req) => {
  const secret = Netlify.env.get('YUMI_SECRET');
  if (!secret) return json({ ok: false, message: 'YUMI_SECRET belum diset di Netlify.' }, 500);
  const p = await verify(new URL(req.url).searchParams.get('t'), secret);
  if (!p) return json({ ok: false, message: 'Link unduh kedaluwarsa. Proses ulang linknya.' }, 403);

  const headers = { 'User-Agent': UA, Accept: '*/*' };
  if (p.p === 'tiktok') headers.Referer = 'https://www.tiktok.com/';
  if (p.p === 'youtube') headers.Referer = 'https://www.youtube.com/';
  const range = req.headers.get('range'); if (range) headers.Range = range;

  const up = await fetch(p.u, { headers, redirect: 'follow' });
  if (!up.ok && up.status !== 206) return json({ ok: false, message: 'Sumber menolak (' + up.status + '). Coba proses ulang.' }, 502);

  const out = new Headers({
    'content-disposition': `attachment; filename="${p.n.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(p.n)}`,
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'access-control-expose-headers': 'content-length, content-disposition',
  });
  for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) { const v = up.headers.get(h); if (v) out.set(h, v); }
  return new Response(up.body, { status: up.status, headers: out });
};

export const config = { path: '/api/download' };

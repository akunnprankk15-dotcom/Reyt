// Netlify Function: musik latar yang di-upload admin, disimpen di Netlify Blobs (dipecah per 4 MB, batas body function 6 MB).
// GET  /api/music            -> { ok, id, parts, type, size, name }  (info)
// GET  /api/music?part=N     -> potongan ke-N (binary)
// POST /api/music?part=N&total=T&id=ID&type=audio/mpeg&name=..  (admin, body = potongan binary)
// DELETE /api/music          (admin) hapus musik
import { getStore } from '@netlify/blobs';
import { staffOnly } from '../lib/gate.mjs';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS' };
const PART = 4 * 1024 * 1024, MAXP = 4; // maks 16 MB
const st = () => getStore({ name: 'yumi-music', consistency: 'strong' });
const j = (o, status = 200, extra = {}) => Response.json(o, { status, headers: { ...cors, 'Cache-Control': 'no-store', ...extra } });

export default async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const u = new URL(req.url); const s = st();
  try {
    if (req.method === 'GET') {
      const meta = await s.get('meta', { type: 'json' });
      if (!meta) return j({ ok: false, message: 'Belum ada musik.' }, 404);
      if (!u.searchParams.has('part')) return j({ ok: true, ...meta });
      const n = parseInt(u.searchParams.get('part'), 10);
      if (!(n >= 0 && n < meta.parts)) return j({ ok: false, message: 'Part salah' }, 400);
      const buf = await s.get(`${meta.id}_${n}`, { type: 'arrayBuffer' });
      if (!buf) return j({ ok: false, message: 'Part hilang, upload ulang.' }, 404);
      return new Response(buf, { headers: { ...cors, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'public, max-age=31536000, immutable' } });
    }
    await staffOnly(req);
    if (req.method === 'DELETE') { await s.delete('meta'); return j({ ok: true }); }
    if (req.method !== 'POST') return j({ ok: false, message: 'Method salah' }, 405);
    const n = parseInt(u.searchParams.get('part'), 10), total = parseInt(u.searchParams.get('total'), 10);
    const id = String(u.searchParams.get('id') || '').replace(/[^\w-]/g, '').slice(0, 30);
    const type = String(u.searchParams.get('type') || 'audio/mpeg'); const name = String(u.searchParams.get('name') || 'musik').slice(0, 80);
    if (!id || !(total >= 1 && total <= MAXP) || !(n >= 0 && n < total)) return j({ ok: false, message: 'Maksimal 16 MB.' }, 400);
    if (!/^audio\//.test(type)) return j({ ok: false, message: 'File harus audio (MP3/M4A/OGG).' }, 400);
    const buf = await req.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > PART) return j({ ok: false, message: 'Potongan kegedean.' }, 413);
    await s.set(`${id}_${n}`, buf);
    if (n === total - 1) {
      const old = await s.get('meta', { type: 'json' });
      await s.setJSON('meta', { id, parts: total, type, name, size: Number(u.searchParams.get('size')) || null, at: Date.now() });
      if (old && old.id !== id) for (let i = 0; i < old.parts; i++) await s.delete(`${old.id}_${i}`).catch(() => {});
    }
    return j({ ok: true, part: n, done: n === total - 1, id });
  } catch (e) { return j({ ok: false, code: e.code, message: e.message }, e.status || 500); }
};
export const config = { path: '/api/music' };

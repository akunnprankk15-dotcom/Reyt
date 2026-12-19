// Netlify Function: POST /api/resolve  (Node, batas 60 detik)
// Urutan: cek gate (login/blokir/platform/rate limit) -> proses link -> catat log
import core from '../../server/core.js';
import { installKyzz } from '../lib/kyzz.mjs';
installKyzz();
import { checkGate, writeLog, countDaily } from '../lib/gate.mjs';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'POST,OPTIONS' };

export default async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return Response.json({ ok: false, message: 'Pakai POST' }, { status: 405, headers: cors });
  const body = await req.json().catch(() => ({}));
  const url = core.extractUrl(body.url);
  const platform = url ? core.detect(url) : 'other';

  let user = null, quota = null;
  try { ({ user, quota } = await checkGate(req, platform)); }
  catch (e) { return Response.json({ ok: false, code: e.code || 'gate', message: e.message }, { status: e.status || 403, headers: cors }); }

  try {
    const data = await core.resolveForClient(body.url);
    const [, q] = await Promise.all([writeLog(user, data), countDaily(quota)]);
    return Response.json(q ? { ...data, quota: q } : data, { headers: cors });
  } catch (e) {
    console.warn('[resolve]', e.details || e.message);
    return Response.json({ ok: false, platform: e.platform, message: e.message, details: e.details }, { status: e.status || 422, headers: cors });
  }
};

export const config = { path: '/api/resolve' };

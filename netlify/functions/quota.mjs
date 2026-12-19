// Netlify Function: GET /api/quota  -> { limit, used, left } (-1 = unli)
import { quotaInfo } from '../lib/gate.mjs';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization', 'Cache-Control': 'no-store' };
export default async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  try { return Response.json({ ok: true, ...(await quotaInfo(req)) }, { headers: cors }); }
  catch (e) { return Response.json({ ok: false, code: e.code, message: e.message }, { status: e.status || 400, headers: cors }); }
};
export const config = { path: '/api/quota' };

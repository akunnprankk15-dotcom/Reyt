// Netlify Function:
//   GET  /api/tools/quota          -> jatah fitur hari ini { limit, used, left } (-1 = unli)
//   POST /api/tools/ticket {tool}  -> cek login + jatah, potong 1, kasih tiket 2 menit buat /api/tool (edge)
import crypto from 'node:crypto';
import { toolGate, toolInfo } from '../lib/gate.mjs';

// gratis = gak motong jatah harian (cari, info, game). Tetap wajib login + rate limit.
export const FREE_TOOLS = ['yts', 'ttsearch', 'pinsearch', 'spotsearch', 'lirik', 'chord', 'resep', 'kbbi', 'cuaca', 'gempa', 'kurs', 'shortlink', 'zodiak', 'qrcode', 'tebakgambar', 'asahotak', 'caklontong', 'tebakkata', 'siapakahaku', 'stickers'];
const TOOL_IDS = ['chat', 'summarize', 'humanize', 'text2img', 'removebg', 'ocr', 'brat', 'bratvid', 'smeme', 'qc', 'stickers', 'qrcode', 'ssweb', 'tts', 'nokia', 'compress', ...FREE_TOOLS];
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Cache-Control': 'no-store' };
const out = (o, status = 200) => Response.json(o, { status, headers: cors });

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', process.env.YUMI_SECRET).update(body).digest('base64url').slice(0, 32);
  return body + '.' + mac;
}

export default async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const path = new URL(req.url).pathname;
  try {
    if (path.endsWith('/quota')) return out({ ok: true, ...(await toolInfo(req)) });
    if (req.method !== 'POST') return out({ ok: false, message: 'Pakai POST' }, 405);
    if (!process.env.YUMI_SECRET) return out({ ok: false, message: 'YUMI_SECRET belum diset.' }, 500);
    const { tool } = await req.json().catch(() => ({}));
    if (!TOOL_IDS.includes(tool)) return out({ ok: false, message: 'Fitur gak dikenal.' }, 400);
    const g = await toolGate(req, tool, FREE_TOOLS.includes(tool));
    const ticket = sign({ k: 'tool', tool, uid: g.user.uid, exp: Date.now() + 120000 });
    return out({ ok: true, ticket, limit: g.limit, used: g.used, left: g.left });
  } catch (e) {
    return out({ ok: false, code: e.code, message: e.message }, e.status || 400);
  }
};

export const config = { path: ['/api/tools/quota', '/api/tools/ticket'] };

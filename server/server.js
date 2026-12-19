/**
 * YumiUtilityWeb API v2 (mode server: VPS / Pterodactyl / panel bot)
 * POST /api/resolve { url }  ·  GET /api/download?t=  ·  GET /api/health
 * Logika provider ada di core.js.
 */
'use strict';
const express = require('express');
const path = require('path');
const fs = require('fs');
const { resolveForClient, verify, health, UA } = require('./core');

const PORT = Number(process.env.PORT || process.env.SERVER_PORT || 3000);
const PUBLIC_DIR = path.resolve(__dirname, process.env.PUBLIC_DIR || '../public');
const ALLOW_ORIGINS = (process.env.ALLOW_ORIGINS || '*').split(',').map(s => s.trim());
const RATE = { windowMs: 60 * 1000, max: Number(process.env.RATE_MAX || 20) };

/* ============================== APP ============================== */
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '16kb' }));

app.use('/api', (req, res, next) => {
  const o = req.headers.origin;
  if (o && (ALLOW_ORIGINS.includes('*') || ALLOW_ORIGINS.includes(o))) {
    res.setHeader('Access-Control-Allow-Origin', ALLOW_ORIGINS.includes('*') ? '*' : o);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length,Content-Disposition');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// rate limit sederhana per IP, khusus resolve
const hits = new Map();
function limiter(req, res, next) {
  const now = Date.now(); const ip = req.ip || 'x';
  const arr = (hits.get(ip) || []).filter(t => now - t < RATE.windowMs); arr.push(now); hits.set(ip, arr);
  if (arr.length > RATE.max) return res.status(429).json({ ok: false, message: 'Kebanyakan request. Tunggu semenit ya.' });
  next();
}
setInterval(() => hits.clear(), 10 * 60 * 1000).unref();

app.get('/api/health', (req, res) => res.json(health()));

app.post('/api/resolve', limiter, async (req, res) => {
  try { res.json(await resolveForClient(req.body?.url)); }
  catch (e) {
    console.warn('[resolve]', e.details || e.message);
    res.status(e.status || 422).json({ ok: false, platform: e.platform, message: e.message, details: e.details });
  }
});

// Stream file lewat server: header Content-Disposition bikin browser langsung nyimpen, bukan buka tab
app.get('/api/download', async (req, res) => {
  const p = verify(req.query.t);
  if (!p) return res.status(403).json({ ok: false, message: 'Link unduh kedaluwarsa. Proses ulang linknya.' });
  try {
    const headers = { 'User-Agent': UA, Accept: '*/*' };
    if (p.p === 'tiktok') headers.Referer = 'https://www.tiktok.com/';
    if (p.p === 'youtube') headers.Referer = 'https://www.youtube.com/';
    if (req.headers.range) headers.Range = req.headers.range;
    const up = await fetch(p.u, { headers, redirect: 'follow' });
    if (!up.ok && up.status !== 206) return res.status(502).json({ ok: false, message: 'Sumber menolak (' + up.status + '). Coba proses ulang.' });
    res.status(up.status);
    ['content-type', 'content-length', 'content-range', 'accept-ranges'].forEach(h => { const v = up.headers.get(h); if (v) res.setHeader(h, v); });
    res.setHeader('Content-Disposition', `attachment; filename="${p.n.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(p.n)}`);
    res.setHeader('Cache-Control', 'no-store');
    const { Readable } = require('stream');
    const stream = Readable.fromWeb(up.body);
    req.on('close', () => stream.destroy());
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  } catch (e) {
    if (!res.headersSent) res.status(502).json({ ok: false, message: 'Gagal ambil file: ' + e.message });
  }
});

// Frontend
if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR, { extensions: ['html'], setHeaders: (res, f) => { if (/sw\.js$|index\.html$/.test(f)) res.setHeader('Cache-Control', 'no-cache'); } }));
}

app.listen(PORT, () => {
  console.log(`[yumi] jalan di port ${PORT}`);
  console.log('[yumi] provider:', JSON.stringify(health().providers));
  if (!process.env.YUMI_SECRET) console.log('[yumi] tip: set YUMI_SECRET biar link unduh tetap valid setelah restart');
});

module.exports = { app };

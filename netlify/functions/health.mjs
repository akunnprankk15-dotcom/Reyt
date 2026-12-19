// Netlify Function: GET /api/health
import core from '../../server/core.js';
import { installKyzz } from '../lib/kyzz.mjs';
installKyzz();
export default async () => Response.json({ ...core.health(), host: 'netlify', gate: !!process.env.FIREBASE_PROJECT_ID }, { headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } });
export const config = { path: '/api/health' };

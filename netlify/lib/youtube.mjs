// Provider YouTube khusus Netlify (gak butuh yt-dlp).
// 1) youtubei.js client ANDROID: video MP4 yang udah ada suaranya (biasanya 360p)
// 2) @distube/ytdl-core: audio terbaik + video HD (tanpa suara, karena YouTube misahin video & audio di HD)
// Link googlevideo terikat IP server, jadi unduhnya tetap lewat /api/download (edge) yang udah teruji bisa.
import { Innertube } from 'youtubei.js';
import * as YD from '@distube/ytdl-core';

const idOf = (url) => {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtu.be')) return u.pathname.slice(1, 12);
    const m = u.pathname.match(/\/(shorts|embed|live|v)\/([\w-]{11})/); if (m) return m[2];
    return u.searchParams.get('v');
  } catch { return null; }
};
const dur = (s) => { s = Math.round(Number(s) || 0); if (!s) return null; const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
// Opsional: cookie akun YouTube (akun tumbal!) di env Netlify YT_COOKIE biar gak kena "confirm you're not a bot"
const COOKIE = process.env.YT_COOKIE || '';
const mb = (n) => (n ? Number(n) : null);

export async function youtubeNetlify(url) {
  const id = idOf(url); if (!id) throw new Error('ID video YouTube gak kebaca');
  const items = []; let meta = {}; const errs = [];

  // 1) video + suara
  try {
    const yt = await Innertube.create({ generate_session_locally: true, retrieve_player: true, ...(COOKIE ? { cookie: COOKIE } : {}) });
    for (const client of ['ANDROID', 'IOS', 'ANDROID_VR', 'TV']) {
      try {
        const info = await yt.getBasicInfo(id, { client });
        const ps = info.playability_status; if (ps && ps.status !== 'OK') { errs.push(client + ': ' + (ps.reason || ps.status)); continue; }
        const b = info.basic_info || {};
        meta = { title: b.title, author: b.author, thumbnail: b.thumbnail?.[0]?.url, duration: dur(b.duration) };
        const muxed = (info.streaming_data?.formats || []).filter(f => f.has_video && f.has_audio);
        for (const f of muxed) {
          const u = f.url || (await f.decipher(yt.session.player).catch(() => null));
          if (u) items.push({ type: 'video', label: 'Video + suara', quality: f.quality_label || '360p', ext: 'mp4', url: u, size: mb(f.content_length) });
        }
        if (items.length) break;
      } catch (e) { errs.push(client + ': ' + e.message); }
    }
  } catch (e) { errs.push('youtubei: ' + e.message); }

  // 2) audio + video HD
  try {
    const yd = new YD.Ytdl(COOKIE ? { cookie: COOKIE } : {});
    const i = await yd.getInfo('https://www.youtube.com/watch?v=' + id);
    const d = i.videoDetails || {};
    if (!meta.title) meta = { title: d.title, author: d.author?.name, thumbnail: d.thumbnails?.slice(-1)[0]?.url, duration: dur(d.lengthSeconds) };
    const ok = (i.formats || []).filter(f => f.url && !f.isHLS && !f.isDrm && !f.isOtf && !f.isDrc);
    if (!items.length) ok.filter(f => f.hasVideo && f.hasAudio).forEach(f => items.push({ type: 'video', label: 'Video + suara', quality: f.qualityLabel || null, ext: f.container || 'mp4', url: f.url, size: mb(f.contentLength) }));
    const aud = ok.filter(f => f.hasAudio && !f.hasVideo && f.container === 'mp4' && !f.audioTrack?.id?.includes('.') ).sort((a, b) => (b.audioBitrate || 0) - (a.audioBitrate || 0))[0]
      || ok.filter(f => f.hasAudio && !f.hasVideo).sort((a, b) => (b.audioBitrate || 0) - (a.audioBitrate || 0))[0];
    if (aud) items.push({ type: 'audio', label: 'Audio', quality: aud.audioBitrate ? aud.audioBitrate + 'kbps' : 'Audio', ext: aud.container === 'mp4' ? 'm4a' : (aud.container || 'm4a'), url: aud.url, size: mb(aud.contentLength) });
    const byH = {};
    ok.filter(f => f.hasVideo && !f.hasAudio && f.container === 'mp4' && f.height && f.height <= 1080).forEach(f => { const c = byH[f.height]; if (!c || (f.bitrate || 0) > (c.bitrate || 0)) byH[f.height] = f; });
    Object.values(byH).sort((a, b) => b.height - a.height).filter(f => f.height >= 480).slice(0, 3)
      .forEach(f => items.push({ type: 'video', label: 'Video HD tanpa suara', quality: f.qualityLabel || f.height + 'p', ext: 'mp4', url: f.url, size: mb(f.contentLength) }));
  } catch (e) { errs.push('ytdl-core: ' + e.message); }

  if (!items.length) { const e = new Error('YouTube lagi nolak server (' + (errs.find(x => /bot|sign in/i.test(x)) ? 'minta verifikasi bot' : 'gagal') + '). ' + errs.join(' | ').slice(0, 160)); throw e; }
  return { meta, items, provider: 'youtubei+ytdl' };
}

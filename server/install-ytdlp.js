// Unduh binary yt-dlp standalone (tanpa Python) ke ./bin. Jalan otomatis setelah npm install.
const fs = require('fs'); const path = require('path');
const dir = path.join(__dirname, 'bin'); const dest = path.join(dir, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
const asset = process.platform === 'win32' ? 'yt-dlp.exe' : process.platform === 'darwin' ? 'yt-dlp_macos' : (process.arch === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux');
(async () => {
  if (process.env.SKIP_YTDLP) return console.log('[yt-dlp] dilewati (SKIP_YTDLP)');
  try {
    fs.mkdirSync(dir, { recursive: true });
    const r = await fetch('https://github.com/yt-dlp/yt-dlp/releases/latest/download/' + asset);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer())); fs.chmodSync(dest, 0o755);
    console.log('[yt-dlp] terpasang di', dest);
  } catch (e) { console.warn('[yt-dlp] gagal unduh (' + e.message + '). API tetap jalan pakai provider lain.'); }
})();

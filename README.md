# YUMI. v2 · Media Downloader

## Admin Panel
Ada di `public/admin.html`. Tutorial lengkap: `TUTORIAL-ADMIN.md`.
Env Netlify tambahan: `FIREBASE_PROJECT_ID`.

## Deploy ke Netlify (tanpa VPS, gratis)

> Jangan pakai drag & drop (Netlify Drop): cara itu cuma upload tampilan, backend-nya gak ikut jalan.

1. Bikin repo baru di GitHub (bisa dari HP lewat github.com > New repository).
2. Upload SEMUA isi folder `yumi/` ke repo itu (Add file > Upload files). Pastikan `netlify.toml`, `package.json`, folder `netlify/`, `public/`, `server/` ada di root repo.
3. Netlify > Add new project > Import from Git > pilih repo. Setelan build biarin default (udah diatur `netlify.toml`).
4. Project configuration > Environment variables > tambah `YUMI_SECRET` = string acak panjang (contoh: ketik asal 40 huruf+angka). **Wajib**, tanpa ini tombol unduh error.
5. Deploy. Buka `https://namaweb.netlify.app/api/health`, kalau muncul `"ok":true` berarti backend hidup.

Di Netlify yang jalan: TikTok (tikwm), Facebook, Instagram, Pinterest, Threads, CapCut, Spotify, MediaFire, GDrive lewat btch-downloader.
yt-dlp gak bisa dipasang di Netlify, jadi YouTube & X paling sering gagal di sini. Butuh YouTube stabil = mode VPS/panel + cookies.

File besar tetap aman: unduhan lewat Edge Function yang streaming, gak kena batas 6 MB.


Frontend neo-brutalism + backend downloader beneran. Dibuat ulang dari YumiUtilityWeb v1.4.

```
yumi/
├─ firestore.rules      ← paste ke Firebase Console > Firestore > Rules
├─ TUTORIAL-ADMIN.md
├─ netlify.toml         ← setelan Netlify
├─ package.json         ← dependensi buat Netlify
├─ netlify/
│  ├─ functions/        ← /api/resolve, /api/health
│  └─ edge-functions/   ← /api/download (streaming)
├─ public/              ← tampilan web (HTML/CSS/JS polos, tanpa build)
│  ├─ index.html
│  ├─ style.css
│  ├─ script.js
│  ├─ config.js         ← SEMUA setelan lu di sini
│  ├─ firebase.js← login Google (aktif otomatis kalau config diisi)
│  ├─ manifest.json, sw.js, icons/
└─ server/              ← API Node.js (Express), dipakai mode VPS/panel
   ├─ core.js           ← logika provider, dipakai Netlify & VPS
   ├─ server.js
   ├─ install-ytdlp.js  ← unduh yt-dlp otomatis waktu npm install
   └─ package.json
```

## Alternatif: jalanin di VPS / Pterodactyl / panel bot

```bash
cd server
npm install          # sekalian unduh yt-dlp ke server/bin
npm start            # buka http://IP:3000
```

Backend sekalian nyajiin folder `public/`, jadi cukup satu server.
Di Pterodactyl, port dibaca otomatis dari `SERVER_PORT`. Startup command: `cd server && npm install && npm start`.

### Environment (opsional tapi disaranin)

| Variabel | Fungsi |
|---|---|
| `YUMI_SECRET` | String acak panjang. Biar link unduh tetap valid setelah restart. |
| `PORT` | Port server (default 3000). |
| `ALLOW_ORIGINS` | Domain frontend kalau dipisah, misal `https://yumi.domainlu.com`. Default `*`. |
| `RATE_MAX` | Maks proses link per IP per menit (default 20). |
| `YTDLP_COOKIES` | Path file cookies.txt (default `server/cookies.txt`). |

## Sumber data per platform

Tiap platform punya beberapa jalur. Kalau satu gagal, otomatis lanjut ke berikutnya.

| Platform | Urutan jalur |
|---|---|
| TikTok | tikwm → btch-downloader → yt-dlp |
| YouTube | yt-dlp → btch |
| Instagram | btch → yt-dlp |
| Facebook | btch → yt-dlp |
| X/Twitter | yt-dlp → btch |
| Threads, Pinterest, SoundCloud, Douyin | btch → yt-dlp |
| CapCut, Spotify, MediaFire, Google Drive | btch |
| Link lain | yt-dlp (1000+ situs) |

Sudah dites dari server: TikTok (video HD tanpa WM, SD, MP3, unduh file asli), Facebook, Pinterest.

### YouTube & Instagram suka gagal?
Dua platform ini ngeblok IP server/datacenter ("Sign in to confirm you're not a bot").
Solusinya: ekspor cookies dari browser yang lagi login (ekstensi "Get cookies.txt LOCALLY"),
simpan sebagai `server/cookies.txt`, restart. Pakai akun cadangan, jangan akun utama.
Update yt-dlp rutin: `npm run update-ytdlp`.

## Endpoint API

- `POST /api/resolve` body `{ "url": "..." }` → judul, thumbnail, durasi, daftar file
- `GET /api/download?t=TOKEN` → stream file + paksa nyimpen (token ditandatangani, berlaku 1 jam, jadi server lu gak bisa dipake jadi proxy bebas)
- `GET /api/health` → status provider

## Frontend & backend beda tempat?
Upload `public/` ke hosting statis (Vercel, Netlify, GitHub Pages), lalu di `public/config.js` isi
`apiBase: 'https://alamat-backend-lu'` dan set `ALLOW_ORIGINS` di backend ke domain frontend.
Kalau backend mati, TikTok tetap jalan langsung dari browser (mode langsung).

## Login Google (nanti)
1. Firebase Console → bikin project → tambah Web App → salin config.
2. Authentication → Sign-in method → Google → Enable.
3. Authentication → Settings → Authorized domains → tambah domain web lu.
4. Tempel config ke `FIREBASE_CONFIG` di `public/firebase.js`. Tombol login langsung aktif. Lanjut ke `TUTORIAL-ADMIN.md`.

Catatan: login sekarang cuma buat nama & foto. Koin/limit masih di localStorage, jadi masih bisa direset user.
Kalau nanti mau koin aman, pindahin ke Firestore + cek token Firebase di backend.

## Yang berubah dari v1.4
- Tombol unduh dulu palsu (judul dummy, ukuran 12.4 MB, gagal acak 10%). Sekarang ngambil file beneran.
- 12 platform dikenali otomatis, kolom berubah warna sesuai platform.
- Pilih kualitas: HD/SD tanpa watermark, resolusi YouTube, MP3, foto slide (unduh satu-satu atau semua).
- Progress bar unduhan, pratinjau video/audio sebelum unduh, salin link file.
- Teks share panjang dibersihin otomatis, auto-proses saat tempel, tombol TEMPEL dari clipboard, shortcut `/`.
- Antrian sampai 5 link (video terbaik atau audio aja).
- Riwayat pakai thumbnail, cari judul, filter platform, favorit, ekspor/impor JSON.
- Share langsung dari aplikasi TikTok/IG ke YUMI (setelah dipasang sebagai PWA di Android).
- Status server real di pojok atas.
- v2.2: Admin Panel baru (`admin.html`) yang aman beneran: role dicek Firestore Rules + server, bukan dari browser.

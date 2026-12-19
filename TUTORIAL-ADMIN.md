# Tutorial Admin Panel YUMI (dari nol)

## A. Aktifin Login Google + Firestore di Firebase Console
1. Buka console.firebase.google.com, login pakai akun Google lu.
2. Klik **Create a project** (atau **Add project**). Kasih nama, misal `yumi-web`. Google Analytics boleh dimatiin. Klik **Create project**.
3. Di halaman project, klik ikon **</>** (Web). Nama app: `yumi`. **Hosting gak usah dicentang.** Klik **Register app**.
4. Muncul kode `const firebaseConfig = {...}`. Copy 6 baris isinya (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId) ke `public/firebase.js` bagian `FIREBASE_CONFIG`.
5. Menu kiri **Build → Authentication → Get started**. Tab **Sign-in method** → klik **Google** → nyalain **Enable** → pilih email support (email lu) → **Save**.
6. Masih di Authentication, tab **Settings → Authorized domains → Add domain**. Masukin domain Netlify lu, contoh `namaweb.netlify.app` (tanpa https://). Tanpa ini login error `auth/unauthorized-domain`.
7. Menu kiri **Build → Firestore Database → Create database**. Lokasi pilih **asia-southeast2 (Jakarta)**. Mode pilih **Start in production mode**. Klik **Create**.

## B. Pasang Firestore Rules
1. Buka file `firestore.rules` (di folder paling luar), email admin udah diisi `rifakelihu@gmail.com`. Kalau mau ganti, ubah di sini dan di `public/firebase.js`.
2. Firebase Console → **Firestore Database → tab Rules**.
3. Hapus semua isi yang ada, paste SEMUA isi `firestore.rules`, klik **Publish**.
4. Kalau ada tulisan merah, berarti ada yang kehapus pas copy. Copy ulang dari atas sampe bawah.

## C. Ganti email admin (2 tempat, harus sama persis)
1. `public/firebase.js` → `ADMIN_EMAILS = ['emaillu@gmail.com']` (buat tampilan & bikin akun admin pertama).
2. `firestore.rules` → `adminEmails()` → `['emaillu@gmail.com']` (ini kunci aslinya, jangan lupa **Publish** ulang).
Mau 2 admin: `['a@gmail.com', 'b@gmail.com']`. Admin lain juga bisa diangkat dari menu USER di Admin Panel tanpa ngedit file.

## D. Cara ngetes
| | Login email admin | Login email biasa |
|---|---|---|
| Profil | Tulisan `// LOGIN GOOGLE · ADMIN` + tombol pink **ADMIN PANEL →** | `// LOGIN GOOGLE · USER`, gak ada tombol admin |
| Buka `namaweb.netlify.app/admin.html` | Masuk ke Ruang Kendali | Ditendang ke beranda + toast merah **"Kamu bukan admin"** |
| Firestore → collection `users` | Dokumen lu `role: "admin"` | Dokumen baru `role: "user"` |
Tes lanjutan: login admin di HP, login email biasa di browser lain (mode incognito). Dari Admin Panel blokir email biasa itu, lalu coba download pakai dia → muncul "Akun lu diblokir admin". Tes rate limit: proses 11 link dalam semenit → toast **"Terlalu banyak, tunggu bentar"**.

## E. Deploy ke Netlify biar admin.html ikut
1. Upload SEMUA isi folder `yumi/` ke GitHub (jangan cuma folder public). `admin.html` & `admin.js` ada di dalam `public/`, jadi otomatis ikut.
2. Netlify → project lu → **Site configuration → Environment variables**, pastiin ada:
   - `YUMI_SECRET` = string acak panjang (udah dari sebelumnya)
   - `FIREBASE_PROJECT_ID` = projectId dari langkah A4 (contoh `yumi-web`). Ini yang nyalain cek blokir, on/off platform & rate limit di server.
3. **Deploys → Trigger deploy → Deploy site**.
4. Cek: buka `namaweb.netlify.app/admin.html` (harus kebuka, bukan "Page not found") dan `namaweb.netlify.app/api/health` (harus ada `"gate":true`).
5. Kalau pakai PWA & tampilan masih lama: tutup semua tab web lu terus buka lagi (cache diganti otomatis).

---

## F. Fitur baru v2.3 (semua diatur dari Admin Panel)

- **Role custom**: SETTING > ROLE & LIMIT > ketik id (misal `vip`) > **+ ROLE** > isi nama, limit/hari, maks/menit > **SIMPAN SETTING**. Habis itu role-nya muncul di dropdown tab USER.
- **Limit**: OWNER & ADMIN selalu unli. USER ikut "Limit default". Limit khusus 1 orang ada di tab USER > kolom *Limit/hari* (kosong = ikut role, `-1` = unli) > **SIMPAN LIMIT**. Limit dihitung di server, reset jam 00:00 WITA.
- **Musik**: SETTING > MUSIK > tempel link MP3 langsung (harus https dan bisa diputer di browser) > nyalain *Putar otomatis*. Browser HP baru ngebunyiin musik setelah pengunjung nyentuh layar sekali, aturan dari Chrome/Safari. Pengunjung bisa matiin lewat tombol ♪ di atas.
- **Kontak dev**: SETTING > KONTAK DEV > link TikTok & nomor WA (pakai 62).
- **Multi-akun**: tab MULTI. Isinya grup akun yang login dari HP/browser yang sama (paling akurat) atau IP yang sama (bisa kebetulan, misal satu WiFi).
- **Profil user**: user bisa ganti nama & @username sendiri. Email disensor (`r***u@gmail.com`), cuma pemilik akun yang bisa tap LIHAT. User lain gak bisa baca data orang lain, itu udah dikunci di Rules.

## G. YouTube di Netlify

YouTube sekarang diproses pakai youtubei.js + ytdl-core, jadi gak butuh yt-dlp lagi. Hasilnya:
- **Video + suara 360p** (YouTube cuma ngasih versi gabungan di 360p)
- **Audio M4A**
- **Video HD 480p–1080p tanpa suara** (YouTube misahin video & audio di HD, dan Netlify gak bisa ngegabungin)

Kadang YouTube bales "Sign in to confirm you're not a bot" karena server Netlify pakai IP datacenter. Biar lebih stabil, pakai cookie **akun YouTube tumbal** (JANGAN akun utama, bisa kena banned):
1. Login YouTube pakai akun tumbal di Chrome laptop, terus pasang ekstensi "Get cookies.txt LOCALLY".
2. Ekspor cookies youtube.com, buka filenya, copy semua isinya.
3. Netlify > Site configuration > Environment variables > Add `YT_COOKIE` > paste > Save.
4. Deploys > Trigger deploy.

## H. Premium, Fitur, Akses Admin (v2.4 - v2.5, 15 Des 2026)

**Premium (beli lewat WA)**
1. SETTING > KONTAK DEV: isi nomor WA (62xxx). Tanpa ini tombol beli gak muncul.
2. SETTING > PREMIUM: harga, role yang dikasih (bawaan `premium`), poin keuntungan.
3. User klik BELI LEWAT WHATSAPP di Profil, chat ke lu bawa username + ID akun.
4. Abis bayar: tab USER, cari orangnya, ganti Role ke PREMIUM.

**Halaman Fitur (tools.html)**
- Menu FITUR di dock bawah + kartu di Beranda.
- Wajib login. Jatah fitur terpisah dari jatah download:
  - user biasa: SETTING > FITUR > "Jatah fitur user biasa" (bawaan 5/hari, 0 = khusus Premium)
  - per role: kolom "Fitur/hari" di ROLE (PREMIUM bawaan 50, -1 = unli)
  - owner & admin: unli
- Tiap fitur bisa dimatiin satu-satu di SETTING > FITUR.
- API key Kyzz disimpen di env Netlify `KYZZ_APIKEY`, gak ada di kode web.

**Akses admin (cuma owner)**
SETTING > AKSES ADMIN: atur admin lain boleh ganti role, atur limit, blokir, hapus user, lihat log, ubah setting.
Admin gak bisa ngangkat admin baru atau ngubah admin lain. Dijaga juga di Firestore Rules.

**Foto & nama dev**
SETTING > KONTAK DEV: nama dev + PILIH FOTO (otomatis dikecilin 256px) atau link foto https.

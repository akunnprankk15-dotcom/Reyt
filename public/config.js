/* =====================================================================
 *  YumiUtilityWeb · CONFIG
 *  Semua yang perlu lu ganti ada di sini. File lain gak usah disentuh.
 * ===================================================================== */
window.YUMI_CONFIG = {
  version: '2.7.0',

  // Alamat backend (folder /server). Kosongin kalau frontend & backend satu server.
  // Contoh kalau beda server: 'https://api-yumi.domainlu.com'
  apiBase: '',

  // Kalau backend mati, TikTok tetap bisa diproses langsung dari browser.
  directTikTokFallback: true,

  creator: {
    name: 'Yuumiᥫ᭡',
    tiktok: 'https://tiktok.com/@USERNAME_LU',
    whatsapp: '628XXXXXXXXXX', // tanpa + dan spasi
  },

  // Sistem koin & limit harian. Set enabled:false kalau mau bebas tanpa batas.
  economy: {
    enabled: true,
    dailyLimit: 10,
    vipDailyLimit: 100,
    startingCoins: 10,
    checkinCoins: 3,
    costPerDownload: 1,
  },

  maxBatchLinks: 5,

  // Pengumuman di atas beranda. Kosongin text buat nyembunyiin.
  announcement: { text: '', tone: 'yellow' }, // tone: yellow | pink | blue
  maintenance: false,

  // Login Google, email admin, dan config Firebase sekarang ada di firebase.js

  quotes: [
    'Download pelan-pelan, yang penting selesai.',
    'Jangan lupa istirahat, Boss.',
    'Konten bagus datang dari kepala yang tenang.',
    'Hari ini berat? Besok pasti lebih ringan.',
    'Yang penting bukan cepat, tapi konsisten.',
  ],
};

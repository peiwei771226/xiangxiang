// 讓 App 沒網路也打得開。更新程式後，把 VERSION 改一下就會換新版。
const VERSION = 'v1.9.0';
const CACHE = 'xiangxiang-' + VERSION;
const SHELL = [
  './', 'index.html', 'css/styles.css', 'js/app.js', 'js/logic.js', 'js/zip.js', 'js/firebase-config.js',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/apple-touch-icon.png',
  'icons/illus.jpg', 'icons/cat-face.jpg', 'icons/login-art.jpg',
];
const FB = 'https://www.gstatic.com/firebasejs/10.14.1/';
const FB_FILES = ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map((f) => FB + f);

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(SHELL);
    await Promise.all(FB_FILES.map((u) => c.add(u).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Firebase 程式庫：有快取就用快取
  if (url.href.startsWith(FB)) {
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    })));
    return;
  }
  // 字型：有快取就用快取
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    }).catch(() => new Response('', { status: 504 }))));
    return;
  }
  // 自己的檔案：先用網路拿最新的，沒網路才用快取
  if (url.origin === self.location.origin) {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
  }
  // 其他（Google 登入、資料庫、Gemini）不處理
});

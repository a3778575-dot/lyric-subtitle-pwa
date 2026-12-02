// 離線快取：只快取本站的外殼檔案，不處理使用者的音檔（音檔只在記憶體內）。
// 每次更新網頁內容，請把 CACHE 的版本號 +1，使用者才會拿到新版。
const CACHE = "lyric-subtitle-v9";
const SHELL = ["./", "index.html", "han.js", "correct-lyrics.js", "correction-workspace.js", "workspace.css", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  // 網路優先（有網路就拿最新版），失敗才用快取
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match("index.html")))
  );
});





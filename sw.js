// يحفظ المختبرات على الجهاز لتعمل دون إنترنت بعد أول تشغيل
const CACHE = 'vr-labs-g9-v3';
const PRECACHE = [
  "./",
  "./biology/",
  "./chemistry/",
  "./physics/",
  "./math/",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./manifest.webmanifest",
  "./sfx.js",
  "./vendor/fonts/cairo-arabic-400-normal.woff2",
  "./vendor/fonts/cairo-arabic-700-normal.woff2",
  "./vendor/fonts/cairo-arabic-800-normal.woff2",
  "./vendor/fonts/cairo-latin-400-normal.woff2",
  "./vendor/fonts/cairo-latin-700-normal.woff2",
  "./vendor/fonts/cairo-latin-800-normal.woff2",
  "./vendor/fonts/cairo.css",
  "./vendor/profiles/generic-hand/left.glb",
  "./vendor/profiles/generic-hand/profile.json",
  "./vendor/profiles/generic-hand/right.glb",
  "./vendor/profiles/generic-trigger/left.glb",
  "./vendor/profiles/generic-trigger/none.glb",
  "./vendor/profiles/generic-trigger/profile.json",
  "./vendor/profiles/generic-trigger/right.glb",
  "./vendor/profiles/meta-quest-touch-plus-v2/left.glb",
  "./vendor/profiles/meta-quest-touch-plus-v2/profile.json",
  "./vendor/profiles/meta-quest-touch-plus-v2/right.glb",
  "./vendor/profiles/meta-quest-touch-plus/left.glb",
  "./vendor/profiles/meta-quest-touch-plus/profile.json",
  "./vendor/profiles/meta-quest-touch-plus/right.glb",
  "./vendor/profiles/meta-quest-touch-pro/left.glb",
  "./vendor/profiles/meta-quest-touch-pro/profile.json",
  "./vendor/profiles/meta-quest-touch-pro/right.glb",
  "./vendor/profiles/oculus-touch-v2/left.glb",
  "./vendor/profiles/oculus-touch-v2/profile.json",
  "./vendor/profiles/oculus-touch-v2/right.glb",
  "./vendor/profiles/oculus-touch-v3/left.glb",
  "./vendor/profiles/oculus-touch-v3/profile.json",
  "./vendor/profiles/oculus-touch-v3/right.glb",
  "./vendor/profiles/profilesList.json",
  "./vendor/three/build/three.module.js",
  "./vendor/three/examples/jsm/controls/OrbitControls.js",
  "./vendor/three/examples/jsm/libs/motion-controllers.module.js",
  "./vendor/three/examples/jsm/loaders/GLTFLoader.js",
  "./vendor/three/examples/jsm/utils/BufferGeometryUtils.js",
  "./vendor/three/examples/jsm/webxr/XRControllerModelFactory.js",
  "./vendor/three/examples/jsm/webxr/XRHandMeshModel.js",
  "./vendor/three/examples/jsm/webxr/XRHandModelFactory.js",
  "./vendor/three/examples/jsm/webxr/XRHandPrimitiveModel.js",
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// الصفحات: من الشبكة أولاً (لتصل التحديثات) ثم من الذاكرة عند انقطاع الإنترنت.
// باقي الملفات: من الذاكرة أولاً.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('./')))
    );
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && new URL(req.url).origin === location.origin) {
        const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    }))
  );
});

const FILES = ["apple-touch-icon.png","assets/index-DS9UMkw_.js","assets/index-uu6yw_Fa.css","assets/node.browser-CxsTUyHy.js","assets/node.browser-D2-Zxm9i.js","icon-192.png","icon-512.png","icon.svg","index.html","manifest.webmanifest"];
const VERSION = "f5a01c93899f6365f7644cd90dd60e42278cdf2b35df4e8c8c7a84c901060474";
const DIGESTS = {"apple-touch-icon.png":"sha256-ekrOWARvRJUuOz2osxKL2joo1g/eDubJq+2i4gcaxL0=","assets/index-DS9UMkw_.js":"sha256-e2ZF50lAgbQ76a6nHdufHPlpt35KrDGnx1mDbLyMZ5E=","assets/index-uu6yw_Fa.css":"sha256-Pp/j271uIx1X+UEXaq7GDyajnK6vYvengUXZlOk0qQM=","assets/node.browser-CxsTUyHy.js":"sha256-n7U270yLYqlCua10U4cM/nOVswT4xrRByDmn0vtQJOc=","assets/node.browser-D2-Zxm9i.js":"sha256-mkZs+ceGkraSV9+bCQX4D5mJE5N0MUQc+Y/PUGYMzaI=","icon-192.png":"sha256-C7zw4gVT3+hv7M8d8AHoE+Ty0GbXfIqoMXiIfqAveck=","icon-512.png":"sha256-8Yalk2t4UsGB29A7O5+vthuNKNyfwl1AB9Cm/QdkSyQ=","icon.svg":"sha256-SKr0kcnoJKswvmzGadlXMUfQYr/Txolg5haZqFMjFoU=","index.html":"sha256-Lultg7OKw8iReXFfSaE+PQvVykB86JhhmwEFuNJe7cQ=","manifest.webmanifest":"sha256-/TlP60lqCGdgzrb1VErvhqljyZzkhZ/H8jdvcWE8Ze0="};
// 构建时在文件开头写入 FILES、VERSION 和 DIGESTS。
const prefix = "korean-learner-shell-";
const cacheName = prefix + VERSION;
const scope = self.registration.scope;
const indexUrl = new URL("index.html", scope).href;
const homePaths = [new URL(scope).pathname, new URL(indexUrl).pathname];
const files = new Map(FILES.map(path => [new URL(path, scope).href, DIGESTS[path]]));

// 这些静态文件内容固定，预存和页面加载时的 Origin 等请求头可能不同。
async function cached(url) {
  try {
    return await caches.match(url, { cacheName, ignoreVary: true });
  } catch {
    return undefined;
  }
}

async function verifiedFile([url, expected]) {
  const response = await fetch(url, { cache: "reload", redirect: "error" });
  if (response.status !== 200) throw new Error("无法下载 " + url);
  const bytes = await response.clone().arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if ("sha256-" + btoa(String.fromCharCode(...hash)) !== expected) {
    throw new Error("文件摘要不匹配 " + url);
  }
  return [url, response];
}

async function install() {
  // 发布期间不同文件可能来自不同版本，整套核对通过后再写缓存。
  const entries = await Promise.all(Array.from(files, verifiedFile));
  const existing = await caches.has(cacheName);
  const cache = await caches.open(cacheName);
  try {
    for (const [url, response] of entries) await cache.put(url, response);
  } catch (error) {
    // 仅更新了 worker 代码时，旧页面可能仍在使用同一套文件。
    if (!existing) await caches.delete(cacheName);
    throw error;
  }
}

async function activate() {
  const names = await caches.keys();
  await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName)
    .map(name => caches.delete(name)));
  await self.clients.claim();
}

async function navigate(request) {
  const response = await fetch(request, { cache: "reload" }).catch(() => undefined);
  if (response?.ok) return response;
  return await cached(indexUrl) ?? response ?? Response.error();
}

self.addEventListener("install", event => event.waitUntil(install()));
self.addEventListener("activate", event => event.waitUntil(activate()));
self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(scope)) return;
  if (request.mode === "navigate") {
    if (homePaths.includes(new URL(request.url).pathname)) event.respondWith(navigate(request));
  } else if (request.url !== indexUrl && files.has(request.url)) {
    event.respondWith(cached(request.url).then(hit => hit ?? fetch(request)));
  }
});

const FILES = ["apple-touch-icon.png","assets/index-DtzSPQDP.css","assets/index-TZ54xGeo.js","assets/node.browser-CPq13jDh.js","assets/node.browser-Cd-6mG3g.js","icon-192.png","icon-512.png","icon.svg","index.html","manifest.webmanifest"];
const VERSION = "223585174125911522096a34695872040f8e0d560253c14820e1004d16cbdda7";
const DIGESTS = {"apple-touch-icon.png":"sha256-ekrOWARvRJUuOz2osxKL2joo1g/eDubJq+2i4gcaxL0=","assets/index-DtzSPQDP.css":"sha256-AAr6YnHcn8/EworO4D38sT3OTNoi5hXmaBcnHWYGBM4=","assets/index-TZ54xGeo.js":"sha256-CNogF7wvPOcK5asvYZ4oIymrrBPSMfroaC8bvy/Z0PI=","assets/node.browser-CPq13jDh.js":"sha256-4JxaUfnxFQvFHV17fCy4Yk7sI+sUSBnMd2K9lEggVzM=","assets/node.browser-Cd-6mG3g.js":"sha256-RsNqzulOBRpHsg/YuWuAfykWcDWDecVihHn0wgACTJg=","icon-192.png":"sha256-C7zw4gVT3+hv7M8d8AHoE+Ty0GbXfIqoMXiIfqAveck=","icon-512.png":"sha256-8Yalk2t4UsGB29A7O5+vthuNKNyfwl1AB9Cm/QdkSyQ=","icon.svg":"sha256-SKr0kcnoJKswvmzGadlXMUfQYr/Txolg5haZqFMjFoU=","index.html":"sha256-5O7eQdWtmOqxpBoCFcPBdvPG3xWlrPrEjyTSWzlsb7o=","manifest.webmanifest":"sha256-/TlP60lqCGdgzrb1VErvhqljyZzkhZ/H8jdvcWE8Ze0="};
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

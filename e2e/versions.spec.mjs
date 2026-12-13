import { createHash } from "node:crypto";
import { once } from "node:events";
import { cpSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { expect, test as base } from "@playwright/test";
import { field, login } from "./app.ts";

const scope = "/korean-learner/";
const other = "other-site-cache";
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json",
};

function release(dir) {
  const worker = readFileSync(join(dir, "sw.js"), "utf8");
  const files = JSON.parse(/^const FILES = (.*);/m.exec(worker)[1]);
  const digests = JSON.parse(/^const DIGESTS = (.*);/m.exec(worker)[1]);
  const version = /^const VERSION = "(.*)";/m.exec(worker)[1];
  const html = readFileSync(join(dir, "index.html"), "utf8");
  const title = /<title>(.*?)<\/title>/.exec(html)[1];
  const script = /<script [^>]*src="\.\/(.*?)"/.exec(html)[1];
  return { dir, files, digests, worker, html, title, script, cache: "korean-learner-shell-" + version };
}

function buildB(a, dir) {
  cpSync(a.dir, dir, { recursive: true });
  const css = /rel="stylesheet"[^>]*href="\.\/(.*?)"/.exec(a.html)[1];
  let html = a.html.replace("</title>", " B</title>").replace("<body>", '<body><span id="version" style="position:fixed;z-index:10">B</span>');
  const files = a.files.map(path => {
    if (path !== a.script && path !== css) return path;
    const next = path.replace(/\.(js|css)$/, "-B.$1");
    renameSync(join(dir, path), join(dir, next));
    html = html.replace(path, next);
    return next;
  }).sort();
  writeFileSync(join(dir, "index.html"), html);

  const hash = createHash("sha256");
  const digests = {};
  for (const path of files) {
    const bytes = readFileSync(join(dir, path));
    hash.update(JSON.stringify([path, bytes.length])).update(bytes);
    digests[path] = "sha256-" + createHash("sha256").update(bytes).digest("base64");
  }
  const body = a.worker.split("\n").slice(3).join("\n");
  writeFileSync(join(dir, "sw.js"), [
    "const FILES = " + JSON.stringify(files) + ";",
    'const VERSION = "' + hash.digest("hex") + '";',
    "const DIGESTS = " + JSON.stringify(digests) + ";", body,
  ].join("\n"));
  return release(dir);
}

const test = base.extend({
  site: async ({ context }, use, info) => {
    await context.route("https://api.anthropic.com/**", route => route.abort("blockedbyclient"));
    const root = mkdtempSync(join(tmpdir(), "korean-learner-"));
    const server = createServer();
    try {
      cpSync("dist", join(root, "A"), { recursive: true });
      const a = release(join(root, "A"));
      const b = buildB(a, join(root, "B"));
      const port = 4190 + info.parallelIndex;
      const home = "http://127.0.0.1:" + port + scope;
      const site = { a, b, home, current: a, fault: null, faultsServed: 0, redirectIndex: false };
      server.on("request", (req, res) => {
        const { pathname } = new URL(req.url, home);
        res.setHeader("Cache-Control", "no-store");
        if (pathname === "/observer") return res.writeHead(200, { "Content-Type": "text/html" }).end("<title>Observer</title>");
        // 只跳转清单里的显式地址，根地址仍直接返回同一份首页。
        if (site.redirectIndex && pathname === scope + "index.html") {
          site.faultsServed++;
          return res.writeHead(302, { Location: scope }).end();
        }
        const path = pathname.slice(scope.length) || "index.html";
        let source = site.current;
        if (!pathname.startsWith(scope) || (path !== "sw.js" && !source.files.includes(path))) {
          return res.writeHead(404).end("server: missing page");
        }
        if (site.fault?.path === path) {
          site.faultsServed++;
          if (site.fault.status !== 200) return res.writeHead(site.fault.status).end("server: unavailable");
          source = a;
        }
        res.writeHead(200, { "Content-Type": types[extname(path)] }).end(readFileSync(join(source.dir, path)));
      });
      server.listen(port, "127.0.0.1");
      await once(server, "listening");
      await use(site);
    } finally {
      server.closeAllConnections();
      server.close();
      rmSync(root, { recursive: true, force: true });
    }
  },
});
test.use({ serviceWorkers: "allow" });

async function activated(page) {
  await expect.poll(() => page.evaluate(async () => {
    const sw = navigator.serviceWorker;
    const reg = await sw.getRegistration();
    return sw.controller?.state === "activated" && sw.controller === reg?.active && !reg.waiting;
  }), { timeout: 10000 }).toBe(true);
}

async function show(page, version) {
  await expect(page).toHaveTitle(version.title);
  if (version.title.endsWith(" B")) {
    await expect(page.locator("#version")).toHaveText("B");
    await expect(page.locator("#version")).toBeVisible();
  }
  await expect(page.getByPlaceholder("粘贴 Claude 密钥")).toBeVisible();
}

async function installA(page, site) {
  await page.goto(site.home);
  await show(page, site.a);
  await activated(page);
  expect(await page.evaluate(() => caches.keys())).toContain(site.a.cache);
}

async function waiting(page) {
  await expect.poll(() => page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return reg.waiting?.state === "installed" && reg.active?.state === "activated";
  }), { timeout: 10000 }).toBe(true);
}

// 在作用域外监听，既能捕获很快失败的安装，也不会妨碍最后一个旧页面关闭后激活。
async function observe(context, site) {
  const page = await context.newPage();
  await page.goto(new URL("/observer", site.home).href);
  await page.evaluate(async home => {
    const reg = await navigator.serviceWorker.getRegistration(home);
    window.registration = reg;
    window.initial = reg.active;
    window.attempts = [];
    reg.addEventListener("updatefound", () => window.attempts.push(reg.installing));
  }, site.home);
  return page;
}

async function failed(observer, site) {
  await observer.waitForFunction(() => window.attempts.length > 0 &&
    window.attempts.every(worker => worker.state === "redundant") &&
    !window.registration.installing && !window.registration.waiting);
  expect(site.faultsServed).toBeGreaterThan(0);
  expect(await observer.evaluate(() => window.registration.active === window.initial &&
    window.initial.state === "activated")).toBe(true);
  const names = await observer.evaluate(() => caches.keys());
  expect(names).toContain(site.a.cache);
  expect(names).not.toContain(site.b.cache);
}

async function offlineA(context, site) {
  await context.setOffline(true);
  const page = await context.newPage();
  const [entry, response] = await Promise.all([
    page.waitForResponse(site.home + site.a.script),
    page.goto(site.home),
  ]);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  expect(response.fromServiceWorker()).toBe(true);
  await show(page, site.a);
  await activated(page);
  expect(entry.fromServiceWorker()).toBe(true);
  expect((await entry.body()).equals(readFileSync(join(site.a.dir, site.a.script)))).toBe(true);
  const cached = await page.evaluate(async cacheName => {
    const response = await caches.match(new URL("index.html", location.href), { cacheName });
    return Array.from(new Uint8Array(await response.arrayBuffer()));
  }, site.a.cache);
  expect(Buffer.from(cached)).toEqual(Buffer.from(site.a.html));
  return page;
}

async function reopenB(context, site) {
  await Promise.all(context.pages().map(page => page.close()));
  const page = await context.newPage();
  await page.goto(site.home);
  await show(page, site.b);
  await activated(page);
  const names = await page.evaluate(() => caches.keys());
  expect(names).not.toContain(site.a.cache);
  expect(names).toContain(site.b.cache);
  await expectCompleteCache(page, site, site.b);
  return page;
}

async function expectCompleteCache(page, site, version) {
  const entries = await page.evaluate(async name => {
    const cache = await caches.open(name);
    return Promise.all((await cache.keys()).map(async req => {
      const bytes = await (await cache.match(req)).arrayBuffer();
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
      return [req.url, "sha256-" + btoa(String.fromCharCode(...digest))];
    }));
  }, version.cache);
  expect(entries.sort()).toEqual(version.files.map(path => [site.home + path, version.digests[path]]).sort());
}

test("V1 联网首次重开就显示 B，关闭所有页面后启用完整 B 并仅清除 A", async ({ page, context, site }) => {
  await installA(page, site);
  await page.evaluate(name => caches.open(name).then(() => true), other);
  await page.close();
  site.current = site.b;
  const online = await context.newPage();
  await online.goto(site.home);
  await show(online, site.b);
  await waiting(online);
  const updated = await reopenB(context, site);
  expect(await updated.evaluate(() => caches.keys())).toContain(other);
});

test("V2 B 文件返回 404，联网 B 可用，断网重开仍是完整 A", async ({ page, context, site }) => {
  await installA(page, site);
  const observer = await observe(context, site);
  await page.close();
  site.current = site.b;
  site.fault = { path: "icon-512.png", status: 404 };
  const online = await context.newPage();
  await online.goto(site.home);
  await show(online, site.b);
  await failed(observer, site);
  await login(online);
  await field(online).fill("草稿");
  await expect(field(online)).toHaveValue("草稿");
  await online.evaluate(() => localStorage.clear());
  await online.close();
  await observer.close();
  await offlineA(context, site);
});

test("V3 首页仍为 A 时拒绝安装 B，断网可用 A，文件一致后再更新成功", async ({ page, context, site }) => {
  await installA(page, site);
  const observer = await observe(context, site);
  await page.close();
  site.current = site.b;
  site.fault = { path: "index.html", status: 200 };
  const mixed = await context.newPage();
  expect((await mixed.goto(site.home)).status()).toBe(200);
  await show(mixed, site.a);
  await failed(observer, site);
  // 页面导航和安装过程都拿到了状态为 200 的旧首页。
  expect(site.faultsServed).toBeGreaterThanOrEqual(2);
  await mixed.close();
  await observer.close();
  await (await offlineA(context, site)).close();
  site.fault = null;
  await context.setOffline(false);
  const online = await context.newPage();
  await online.goto(site.home);
  await show(online, site.b);
  await waiting(online);
  await reopenB(context, site);
});

test("V4 B 等待期间旧页面仍由 A 控制，未刷新且草稿完好", async ({ page, context, site }) => {
  await installA(page, site);
  await login(page);
  await field(page).fill("아직 안 보냈어요");
  await page.evaluate(() => { window.original = navigator.serviceWorker.controller; });
  const navigations = [];
  page.on("framenavigated", frame => {
    if (frame === page.mainFrame()) navigations.push(frame.url());
  });
  site.current = site.b;
  const second = await context.newPage();
  await second.goto(site.home);
  await expect(second).toHaveTitle(site.b.title);
  await expect(field(second)).toBeVisible();
  await waiting(second);
  expect(await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return reg.waiting?.state === "installed" && reg.active === window.original &&
      window.original.state === "activated" && navigator.serviceWorker.controller === window.original;
  })).toBe(true);
  expect(await page.evaluate(() => caches.keys())).toEqual(expect.arrayContaining([site.a.cache, site.b.cache]));
  await expect(field(page)).toHaveValue("아직 안 보냈어요");
  expect(navigations).toEqual([]);
});

test("V5 深层地址保留服务端 404，首页 503 和断网时三个首页地址都可用", async ({ page, context, site }) => {
  await installA(page, site);
  const missing = await page.goto(site.home + "nope/");
  expect(missing.status()).toBe(404);
  expect(missing.fromServiceWorker()).toBe(false);
  expect(await missing.text()).toBe("server: missing page");
  site.fault = { path: "index.html", status: 503 };
  const fallback = await page.goto(site.home);
  expect(site.faultsServed).toBeGreaterThan(0);
  expect(fallback.status()).toBe(200);
  expect(fallback.fromServiceWorker()).toBe(true);
  await show(page, site.a);
  site.fault = null;
  await context.setOffline(true);
  for (const path of ["", "index.html", "index.html?x=1"]) {
    const response = await page.goto(site.home + path);
    expect(response.fromServiceWorker()).toBe(true);
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
    await show(page, site.a);
  }
});

test("V8 安装时遇到跳转就不启用新版，即使首页摘要一致，断网重开仍是完整 A", async ({ page, context, site }) => {
  await installA(page, site);
  const observer = await observe(context, site);
  await page.close();
  site.current = site.b;
  site.redirectIndex = true;
  const online = await context.newPage();
  await online.goto(site.home);
  await show(online, site.b);

  // 成功或失败都结束等待，让误装 B 直接报出多出来的缓存。
  await observer.waitForFunction(() => window.attempts.length > 0 && !window.registration.installing &&
    window.attempts.every(worker => worker.state !== "installing"));
  expect(site.faultsServed).toBeGreaterThan(0);
  expect(await observer.evaluate(() => caches.keys())).not.toContain(site.b.cache);
  await failed(observer, site);
  await expectCompleteCache(observer, site, site.a);
  await online.close();
  await observer.close();
  await offlineA(context, site);
});

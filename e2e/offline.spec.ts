import { expect, test, type Page } from "@playwright/test";
import { bubbles, field, lastReply, login, open, send } from "./app";
import { delta, encode, finish, start, textEnd, textStart } from "./stream";

test.use({ serviceWorkers: "allow" });

async function activated(page: Page) {
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
}

test("P3 首次访问即接管页面，当前版本缓存恰好包含清单全部文件", async ({ page }) => {
  await open(page, { keyPage: true });
  await activated(page);
  const source = await (await page.request.get("/sw.js")).text();
  const paths: string[] = JSON.parse(/^const FILES = (\[.*\]);/m.exec(source)![1]!);
  const version = /^const VERSION = "([0-9a-f]{64})";/m.exec(source)![1]!;
  const cache = "korean-learner-shell-" + version;
  expect(await page.evaluate(() => caches.keys())).toContain(cache);
  const urls = await page.evaluate(async name => {
    const store = await caches.open(name);
    return (await store.keys()).map(request => request.url).sort();
  }, cache);
  expect(urls).toEqual(paths.map(path => new URL(path, page.url()).href).sort());
});

const api = "https://api.anthropic.com";

// 保留原生 fetch，让请求经过浏览器。只在 Playwright 网络层返回假数据。
async function onlineTurn(page: Page) {
  await page.context().route(api + "/**", route => {
    const request = route.request();
    if (request.method() !== "POST" || new URL(request.url()).pathname !== "/v1/messages") {
      return route.abort("blockedbyclient");
    }
    return route.fulfill({
      contentType: "text/event-stream",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: encode([start, textStart(), delta("안녕하세요."), ...textEnd(), ...finish()]),
    });
  });
  await page.goto("/");
  await login(page);
  await activated(page);
  const response = page.waitForResponse(r => r.url().startsWith(api + "/") && r.request().method() === "POST");
  await send(page, "你好");
  await expect(lastReply(page).locator(".korean")).toHaveText("안녕하세요.");
  return response;
}

test("P4 断网刷新后仍能打开并保留整轮问答，再发消息显示网络提示", async ({ page, context }) => {
  await onlineTurn(page);
  await context.setOffline(true);
  // 路由提供的假回复在离线模式下也能返回，断网时改为阻断所有接口请求。
  await context.route(api + "/**", route => route.abort("internetdisconnected"));
  const response = await page.reload();
  expect(response?.fromServiceWorker()).toBe(true);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  await expect(bubbles(page)).toHaveText(["你好"]);
  await expect(lastReply(page).locator(".korean")).toHaveText("안녕하세요.");
  await send(page, "明天见");
  await expect(page.getByRole("alert").getByText("网络连不上，没收到回复。请检查网络后重试。", { exact: true })).toBeVisible();
});

test("P5 V6 接管后接口响应不由离线服务提供，所有缓存都没有接口条目", async ({ page }) => {
  const response = await onlineTurn(page);
  expect(response.fromServiceWorker()).toBe(false);
  const entries = await page.evaluate(async origin => {
    const requests = await Promise.all((await caches.keys()).map(async name => (await caches.open(name)).keys()));
    return requests.flat().map(r => r.url).filter(url => new URL(url).origin === origin);
  }, api);
  expect(entries).toEqual([]);
});

test("P6 激活后只清除旧版缓存，保留其他缓存及内容", async ({ page }) => {
  // 先打开同源静态文件，此时应用尚未运行。
  await page.goto("/icon.svg");
  const old = "korean-learner-shell-old";
  const other = "other-site-cache";
  await page.evaluate(async names => {
    for (const name of names) {
      const store = await caches.open(name);
      await store.put("/sample", new Response(name + "-data"));
    }
  }, [old, other]);
  await open(page, { keyPage: true });
  await activated(page);
  const names = await page.evaluate(() => caches.keys());
  expect(names).not.toContain(old);
  expect(names).toContain(other);
  expect(await page.evaluate(async cacheName =>
    (await caches.match("/sample", { cacheName }))?.text(), other)).toBe(other + "-data");
});

test("P7 接管已打开的页面时不自动刷新，保留输入框草稿", async ({ page }) => {
  // 仅推迟原生注册调用，保证草稿早于首次接管。
  await page.addInitScript(() => {
    const sw = navigator.serviceWorker;
    const register = sw.register.bind(sw);
    sw.register = async (...args) => {
      await new Promise(resolve => window.addEventListener("draft-ready", resolve, { once: true }));
      return register(...args);
    };
  });
  await open(page);
  await field(page).fill("还没发出去");
  expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
  const navigations: string[] = [];
  page.on("framenavigated", frame => {
    if (frame === page.mainFrame()) navigations.push(frame.url());
  });
  await page.evaluate(() => window.dispatchEvent(new Event("draft-ready")));
  await activated(page);
  await expect(field(page)).toHaveValue("还没发出去");
  expect(navigations).toEqual([]);
});

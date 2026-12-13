import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("P1 离线清单覆盖全部静态文件，版本只由文件路径和内容决定", () => {
  const worker = readFileSync("dist/sw.js", "utf8");
  const header = /^const FILES = (\[.*\]);\nconst VERSION = "([0-9a-f]{64})";\nconst DIGESTS = (\{.*\});/.exec(worker);
  expect(header).not.toBeNull();
  const files = readdirSync("dist", { recursive: true })
    .filter(path => path !== "sw.js" && statSync("dist/" + path).isFile()).sort();
  expect(JSON.parse(header[1]).sort()).toEqual(files);

  const digests = JSON.parse(header[3]);
  expect(Object.keys(digests).sort()).toEqual(files);
  const digest = createHash("sha256");
  for (const path of files) {
    const bytes = readFileSync("dist/" + path);
    expect(digests[path], path).toBe("sha256-" + createHash("sha256").update(bytes).digest("base64"));
    digest.update(JSON.stringify([path, bytes.length])).update(bytes);
  }
  expect(header[2]).toBe(digest.digest("hex"));
});

test("P2 页面允许缩放、禁止收录、使用默认状态栏，安装清单和图标完整", async ({ page }) => {
  const meta = await page.evaluate(html => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    return Object.fromEntries(Array.from(doc.querySelectorAll("meta[name]"), m => [m.name, m.content]));
  }, readFileSync("dist/index.html", "utf8"));
  expect(meta.robots).toBe("noindex,nofollow");
  expect(meta["apple-mobile-web-app-status-bar-style"]).toBe("default");
  expect(meta.viewport).toBeTruthy();
  expect(meta.viewport).not.toMatch(/user-scalable\s*=\s*no/i);

  const manifest = JSON.parse(readFileSync("dist/manifest.webmanifest", "utf8"));
  expect(manifest).toMatchObject({ start_url: "./", scope: "./", display: "standalone" });
  expect(manifest).not.toHaveProperty("orientation");
  for (const size of [180, 192, 512]) {
    const icon = manifest.icons.find(item => item.sizes === size + "x" + size);
    expect(icon).toBeDefined();
    expect(statSync("dist/" + icon.src).isFile()).toBe(true);
  }
});

test("P9 仅生产模式注册离线服务", () => {
  const source = readFileSync("src/main.tsx", "utf8");
  expect(source).toMatch(/if\s*\(import\.meta\.env\.PROD\)\s*\{\s*navigator\.serviceWorker\??\.register\(/);
  expect(source.match(/\.register\(/g)).toHaveLength(1);
});

test("V7 离线服务不主动跳过等待阶段", () => {
  expect(readFileSync("src/sw.js", "utf8")).not.toContain("skipWaiting");
});

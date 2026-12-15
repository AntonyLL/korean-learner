import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  ask, btn, bubbles, calls, desktop, field, keyName, login, mobile, open, radio, read, startChat,
} from "./app";
import { key } from "./stream";

const invalid = "这看起来不像 Claude 密钥，请检查有没有复制完整或带了多余文字。";
const first = "粘贴 Claude 密钥";
const replacement = "粘贴新的 Claude 密钥";

async function rejectKeys(p: Page, editing: boolean) {
  const input = p.getByPlaceholder(editing ? replacement : first);
  const submit = btn(p, editing ? "保存" : "开始使用");
  for (const value of ["", "  ", "　 "]) {
    await input.fill(value);
    await expect(submit).toBeDisabled();
    expect(await read(p, keyName)).toBe(editing ? key : null);
  }
  for (const value of ["xx-sk-ant-test-0000", "sk-ant-test 0000", "sk-ant-　0000"]) {
    await input.fill(value);
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(p.getByRole("alert")).toHaveText(invalid);
    expect(await read(p, keyName)).toBe(editing ? key : null);
  }
}

test("A1 首次打开仅见密钥页，可显示和隐藏密钥", async ({ page }) => {
  await open(page, { keyPage: true });
  await expect(page.getByRole("heading", { name: "韩语学习器" })).toBeVisible();
  await expect(page.getByText("填入你的 Claude 接口密钥就能开始用。密钥只保存在这台设备的浏览器里，只用来连接 Claude。")).toBeVisible();
  const input = page.getByPlaceholder(first);
  await expect(input).toHaveAttribute("type", "password");
  await input.fill(key);
  await btn(page, "显示密钥").click();
  await expect(input).toHaveAttribute("type", "text");
  await expect(input).toHaveValue(key);
  await btn(page, "隐藏密钥").click();
  await expect(input).toHaveAttribute("type", "password");
  await expect(btn(page, "开始使用")).toBeVisible();
  await expect(page.locator("header, footer, textarea, .empty")).toHaveCount(0);
});

test("密钥页、浮层、实战、答疑和对话输入框均有读屏名称并保留占位文字", async ({ page }) => {
  await open(page, { keyPage: true });
  const secret = page.getByLabel("Claude 密钥", { exact: true });
  await expect(secret).toHaveAccessibleName("Claude 密钥");
  await expect(secret).toHaveAttribute("placeholder", first);
  await login(page);
  const message = page.getByRole("textbox", { name: "消息", exact: true });
  await expect(message).toHaveAttribute("placeholder", "输入中文或韩语");
  await radio(page, "答疑").click();
  await expect(message).toHaveAttribute("placeholder", "问词义、语法，或某句怎么说");
  await radio(page, "实战").click();
  await btn(page, "密钥").click();
  await expect(secret).toHaveAccessibleName("Claude 密钥");
  await expect(secret).toHaveAttribute("placeholder", replacement);
  await btn(page, "关闭").click();
  await startChat(page);
  await expect(message).toHaveAttribute("placeholder", "用韩语回复");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(colorScheme + " 空输入时主按钮使用不透明灰底，填写后变蓝，新对话仍半透明", async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await open(page, { keyPage: true });
    const disabled = colorScheme === "light" ? "rgb(230, 233, 239)" : "rgb(37, 42, 51)";
    async function check(input: Locator, name: string, value: string) {
      const action = btn(page, name);
      await expect(input).toHaveValue("");
      await expect(action).toBeDisabled();
      await expect(action).toHaveCSS("opacity", "1");
      await expect(action).toHaveCSS("background-color", disabled);
      await input.fill(value);
      await expect(action).toBeEnabled();
      await expect(action).toHaveCSS("background-color", "rgb(37, 99, 235)");
    }
    await check(page.getByPlaceholder(first), "开始使用", key);
    await btn(page, "开始使用").click();
    await expect(btn(page, "新对话")).toBeDisabled();
    await expect(btn(page, "新对话")).toHaveCSS("opacity", "0.4");
    await check(field(page), "发送", "你好");
    await btn(page, "密钥").click();
    await check(page.getByPlaceholder(replacement), "保存", key);
  });
}

test("A2 本地校验、修剪和保存密钥，期间无请求", async ({ page }) => {
  await open(page, { keyPage: true });
  const traffic: string[] = [];
  page.on("request", req => traffic.push(req.url()));
  await rejectKeys(page, false);
  await login(page, "  " + key + "  ");
  expect(await read(page, keyName)).toBe(key);
  expect(await calls(page)).toEqual([]);
  expect(traffic).toEqual([]);
});

test("A3 密钥浮层校验、保存、短暂提示、取消及确认清除", async ({ page }) => {
  await open(page);
  await ask(page, "你好", "안녕하세요.");
  const dialog = page.getByRole("dialog");
  await btn(page, "密钥").click();
  await expect(dialog.getByText("当前已保存：sk-ant-••••0000", { exact: true })).toBeVisible();
  await rejectKeys(page, true);
  // 只用同一把假密钥。模拟其他标签页改了存储，以区分本次保存和首次登录。
  await page.evaluate(name => localStorage.setItem(name, ""), keyName);
  await page.getByPlaceholder(replacement).fill("  " + key + " ");
  await btn(page, "保存").click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("密钥已更新")).toBeVisible();
  expect(await read(page, keyName)).toBe(key);
  await expect(page.getByText("密钥已更新")).toBeHidden();
  await btn(page, "密钥").click();
  const clear = btn(page, "清除这台设备上的密钥");
  const draft = page.getByPlaceholder(replacement);
  const saved = dialog.getByText("当前已保存：sk-ant-••••0000", { exact: true });
  const save = dialog.getByText("保存", { exact: true });
  await draft.fill("未保存的输入");
  await clear.click();
  await expect(dialog.getByRole("heading")).toHaveText("清除这台设备上的密钥？");
  await expect(dialog.getByText("清除后需要重新填写密钥才能使用。", { exact: true })).toBeVisible();
  for (const item of [saved, draft, save, clear]) await expect(item).toBeHidden();
  await expect(btn(page, "确认清除")).toBeVisible();
  await expect(btn(page, "取消")).toBeVisible();
  await expect(btn(page, "取消")).toBeFocused();
  await btn(page, "取消").click();
  await expect(dialog.getByRole("heading")).toHaveText("修改 Claude 密钥");
  for (const item of [saved, draft, save, clear]) await expect(item).toBeVisible();
  await expect(draft).toHaveValue("未保存的输入");
  await expect(btn(page, "确认清除")).toBeHidden();
  expect(await read(page, keyName)).toBe(key);
  await clear.click();
  await btn(page, "确认清除").click();
  await expect(page.getByPlaceholder(first)).toBeVisible();
  expect(await read(page, keyName)).toBeNull();
  await login(page);
  await expect(bubbles(page)).toHaveText(["你好"]);
  await expect(btn(page, "朗读：안녕하세요.")).toBeVisible();
});

test("A3 遮罩、关闭和 Esc 都能关浮层并保留记录", async ({ page }) => {
  await open(page);
  await ask(page, "明天见", "내일 봐요.");
  for (const close of [
    () => page.mouse.click(4, 4), () => btn(page, "关闭").click(), () => page.keyboard.press("Escape"),
  ]) {
    await btn(page, "密钥").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await close();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(bubbles(page)).toHaveText(["明天见"]);
    await expect(btn(page, "朗读：내일 봐요.")).toBeVisible();
  }
});

test("E 空状态三行文案和顶栏操作", async ({ page }) => {
  await open(page);
  for (const line of ["想说哪句，直接发给我", "发中文，直接给你韩语说法", "发韩语，帮你看对不对，还能接着聊"]) {
    await expect(page.getByText(line, { exact: true })).toBeVisible();
  }
  for (const name of ["新对话", "密钥"]) await expect(page.locator("header").getByRole("button", { name })).toBeVisible();
});

for (const device of [mobile, desktop]) {
  test.describe("布局 " + device.viewport.width, () => {
    test.use(device);
    test("E 密钥、空状态、长消息和浮层无横向滚动，桌面内容不超过 640", async ({ page }) => {
      async function checkWidth() {
        const widths = await page.evaluate(() => [document.documentElement, document.body, document.querySelector("main")!]
          .map(el => el.scrollWidth - el.clientWidth));
        for (const overflow of widths) expect(overflow).toBeLessThanOrEqual(0);
      }
      await open(page, { keyPage: true });
      await checkWidth();
      await login(page);
      await checkWidth();
      await ask(page, "这个词是什么意思".repeat(20), "자기소개".repeat(40));
      await checkWidth();
      if (!device.isMobile) {
        for (const selector of [".topbar", ".messages", ".composer"]) {
          const width = await page.locator(selector).evaluate(el => el.getBoundingClientRect().width);
          expect(width).toBeLessThanOrEqual(640);
        }
      }
      await btn(page, "密钥").click();
      await checkWidth();
    });
  });
}

test("E 构建产物 index.html 的 CSP 只允许连接 Claude", async ({ page }) => {
  // 预览服务只提供 dist 目录，直接检查返回的 HTML 源码。
  const response = await page.request.get("/index.html");
  expect(response.ok()).toBe(true);
  const html = await response.text();
  const policies = await page.evaluate(source => {
    const doc = new DOMParser().parseFromString(source, "text/html");
    return Array.from(doc.querySelectorAll<HTMLMetaElement>('meta[http-equiv="Content-Security-Policy" i]'), m => m.content);
  }, html);
  expect(policies.flatMap(policy => policy.split(";").map(d => d.trim().split(/\s+/)))
    .filter(d => d[0] === "connect-src")).toEqual([["connect-src", "https://api.anthropic.com"]]);
});

test("E 构建产物的浅色、深色和应用清单主题色", async ({ page }) => {
  const response = await page.request.get("/index.html");
  expect(response.ok()).toBe(true);
  const themes = await page.evaluate(source => {
    const doc = new DOMParser().parseFromString(source, "text/html");
    return Array.from(doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'), m => [m.media, m.content]);
  }, await response.text());
  expect(themes).toHaveLength(2);
  expect(themes).toEqual(expect.arrayContaining([
    ["(prefers-color-scheme: light)", "#FFFFFF"], ["(prefers-color-scheme: dark)", "#1A1E24"],
  ]));
  const manifest = await page.request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBe(true);
  expect((await manifest.json()).theme_color).toBe("#FFFFFF");
});

test("E 深色模式下开始使用是蓝底，接着聊是透明底细边框", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page, { keyPage: true });
  await page.getByPlaceholder(first).fill(key);
  await expect(btn(page, "开始使用")).toHaveCSS("background-color", "rgb(37, 99, 235)");
  await login(page);
  await ask(page, "안녕", "안녕하세요!");
  const chat = btn(page, "接着用韩语聊");
  await expect(chat).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(chat).toHaveCSS("border-width", "1px");
});

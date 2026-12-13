import { devices, expect, test } from "@playwright/test";
import { btn, desktop, mobile, open } from "./app";

const hint = "想当 App 用：先点浏览器的“分享”，选“添加到主屏幕”，从主屏幕打开后再填密钥。";

test.describe("P8 iPhone Safari", () => {
  test.use({ ...mobile, userAgent: devices["iPhone 13"]!.userAgent });

  test("安装提示在说明和输入框之间，390×844 下无横向溢出且按钮完整可见", async ({ page }) => {
    await open(page, { keyPage: true });
    const notice = page.getByText(hint, { exact: true });
    await expect(notice).toBeVisible();
    const description = page.getByText("填入你的 Claude 接口密钥就能开始用。");
    const input = page.getByPlaceholder("粘贴 Claude 密钥");
    const rect = (await notice.boundingBox())!;
    const before = (await description.boundingBox())!;
    expect(before.y + before.height).toBeLessThanOrEqual(rect.y);
    expect(rect.y + rect.height).toBeLessThanOrEqual((await input.boundingBox())!.y);
    const widths = await page.evaluate(() => [document.documentElement, document.body, document.querySelector("main")!]
      .map(el => el.scrollWidth - el.clientWidth));
    for (const overflow of widths) expect(overflow).toBeLessThanOrEqual(0);
    await expect(btn(page, "开始使用")).toBeInViewport({ ratio: 1 });
  });

  test("navigator.standalone 为真时隐藏提示", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
    await open(page, { keyPage: true });
    await expect(page.getByText(hint, { exact: true })).toHaveCount(0);
  });

  test("display-mode 为 standalone 时隐藏提示", async ({ page }) => {
    await page.addInitScript(() => {
      const match = window.matchMedia.bind(window);
      window.matchMedia = query => match(query === "(display-mode: standalone)" ? "all" : query);
    });
    await open(page, { keyPage: true });
    await expect(page.getByText(hint, { exact: true })).toHaveCount(0);
  });

  test("已有密钥时修改密钥浮层不显示提示", async ({ page }) => {
    await open(page);
    await btn(page, "密钥").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(hint, { exact: true })).toHaveCount(0);
  });
});

for (const [name, device, settings, touchPoints, show] of [
  ["桌面标识的 iPad", "Desktop Safari", desktop, 5, true],
  ["安卓 Chrome", "Pixel 7", mobile, 5, false],
  ["桌面 Mac", "Desktop Safari", desktop, 0, false],
  ["桌面 Windows", "Desktop Chrome", desktop, 0, false],
] as const) {
  test.describe("P8 " + name, () => {
    test.use({ ...settings, userAgent: devices[device]!.userAgent });
    test((show ? "显示" : "隐藏") + "安装提示", async ({ page }) => {
      await page.addInitScript(value => Object.defineProperty(navigator, "maxTouchPoints", { value }), touchPoints);
      await open(page, { keyPage: true });
      const notice = page.getByText(hint, { exact: true });
      if (show) await expect(notice).toBeVisible();
      else await expect(notice).toHaveCount(0);
    });
  });
}

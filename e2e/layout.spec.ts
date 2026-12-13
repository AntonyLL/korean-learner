import { expect, test, type Locator } from "@playwright/test";
import { ask, btn, bubbles, desktop, field, keyName, lastReply, mobile, open, read, startChat } from "./app";
import { key } from "./stream";

function rect(locator: Locator) {
  return locator.evaluate(el => {
    const { top, bottom, left, right, width, height } = el.getBoundingClientRect();
    return { top, bottom, left, right, width, height };
  });
}

function near(actual: number, expected: number) {
  expect(Math.abs(actual - expected), `实际 ${actual}，预期 ${expected} ± 1 像素`).toBeLessThanOrEqual(1);
}

test.describe("手机韩文排版", () => {
  test.use(mobile);

  test("用户气泡原样显示混合文字，韩文单独标记且不能朗读", async ({ page }) => {
    await open(page);
    const text = "请问「안녕하세요」和  안녕\n有什么区别？";
    await ask(page, text, "礼貌程度不同。");
    const bubble = bubbles(page);
    expect(await bubble.textContent()).toBe(text);
    await expect(bubble.locator('span[lang="ko"]')).toHaveText(["안녕하세요", "안녕"]);
    await expect(bubble.locator('button, [role="button"]')).toHaveCount(0);
  });

  test("390 宽下整句、行内和气泡里的韩文按词换行", async ({ page }) => {
    await open(page);
    const text = "삶은 계란 두 개면 든든하겠네요! 오늘 점심에는 뭐 먹을 거예요?";
    await ask(page, text, text + "\n例句：" + text);
    const block = lastReply(page).locator('button[data-kind="block"]');
    const inline = lastReply(page).locator('button[data-kind="inline"]');
    const bubble = bubbles(page).locator('span[lang="ko"]');
    for (const target of [block, inline, bubble]) {
      await expect(target).toHaveCSS("word-break", "keep-all");
      expect(await target.textContent()).toBe(text);
      const words = await target.evaluate(el => {
        const node = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()!;
        const range = document.createRange();
        return Array.from(node.textContent!.matchAll(/\S+/g), match => {
          range.setStart(node, match.index);
          range.setEnd(node, match.index + match[0].length);
          return { word: match[0], tops: Array.from(range.getClientRects(), r => r.top) };
        });
      });
      expect(words.map(w => w.word)).toEqual(text.split(" "));
      for (const { word, tops } of words) expect(new Set(tops).size, word).toBe(1);
      expect(new Set(words.flatMap(w => w.tops)).size).toBeGreaterThan(1);
    }
  });

  test("390 宽下标点跟随行内韩文，不进入按钮、朗读名或行首", async ({ page }) => {
    await open(page);
    const text = "数东西用固有数词 하나、둘、셋，后面接量词时变成 한、두、세。";
    await ask(page, "怎么数东西？", text);
    const reply = lastReply(page);
    expect(await reply.textContent()).toBe(text);
    const buttons = reply.locator('button[data-kind="inline"]');
    const words = ["하나", "둘", "셋", "한", "두", "세"];
    await expect(buttons).toHaveText(words);
    const marks = await buttons.evaluateAll(nodes => nodes.map(button => {
      const range = document.createRange();
      range.selectNodeContents(button.querySelector("span")!);
      const word = range.getBoundingClientRect();
      const next = button.nextSibling!;
      range.setStart(next, 0);
      range.setEnd(next, 1);
      const mark = range.getBoundingClientRect();
      return {
        mark: range.toString(), wordTop: word.top, wordBottom: word.bottom,
        markTop: mark.top, markBottom: mark.bottom, markLeft: mark.left, buttonRight: button.getBoundingClientRect().right,
      };
    }));
    expect(marks.map(m => m.mark).join("")).toBe("、、，、、。");
    for (const [i, { wordTop, wordBottom, markTop, markBottom, markLeft, buttonRight }] of marks.entries()) {
      await expect(buttons.nth(i)).toHaveAttribute("aria-label", "朗读：" + words[i]);
      // 两种字体的字框顶边不同。同一行时，彼此的字框都应包含对方的垂直中点。
      const wordMid = (wordTop + wordBottom) / 2;
      const markMid = (markTop + markBottom) / 2;
      expect(markMid).toBeGreaterThan(wordTop);
      expect(markMid).toBeLessThan(wordBottom);
      expect(wordMid).toBeGreaterThan(markTop);
      expect(wordMid).toBeLessThan(markBottom);
      near(markLeft, buttonRight);
    }
    const starts = await reply.evaluate(el => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      const lines: { mid: number; first: string }[] = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const [i, char] of [...node.textContent!].entries()) {
          if (!char.trim()) continue;
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const { top, bottom } = range.getBoundingClientRect();
          if (!lines.some(line => top < line.mid && line.mid < bottom)) {
            lines.push({ mid: (top + bottom) / 2, first: char });
          }
        }
      }
      return lines.map(line => line.first);
    });
    expect(starts.length).toBeGreaterThan(1);
    expect(starts.join("")).not.toMatch(/[，。、]/);
  });
});

for (const device of [mobile, desktop]) {
  test.describe("输入区域 " + device.viewport.width, () => {
    test.use(device);
    test("输入外框、焦点、四行上限和自由滚动", async ({ page }) => {
      await open(page);
      const input = field(page);
      const shell = page.locator(".input-shell");
      const send = btn(page, "发送");
      await input.fill("一");
      await expect(input).toBeFocused();
      await expect(input).toHaveCSS("outline-style", "none");
      await expect(input).toHaveCSS("border-width", "0px");
      await expect(shell).toHaveCSS("border-color", "rgb(37, 99, 235)");
      const single = await rect(shell);
      expect(single.height).toBe(44);
      near(single.bottom, (await rect(send)).bottom);
      const line = (await rect(input)).height;
      expect(line).toBeGreaterThan(0);
      await input.fill("一\n二\n三\n四");
      const four = await rect(shell);
      near((await rect(input)).height, line * 4);
      await input.fill("一\n二\n三\n四\n五\n六");
      const six = await rect(shell);
      expect(six.height).toBe(four.height);
      near(six.bottom, (await rect(send)).bottom);
      for (const bottom of [true, false]) {
        const metrics = await input.evaluate((el, bottom) => {
          el.scrollTop = bottom ? el.scrollHeight : 0;
          return { top: el.scrollTop, visible: el.clientHeight, content: el.scrollHeight };
        }, bottom);
        near(metrics.visible, 4 * line);
        near(metrics.content, 6 * line);
        near(metrics.top, bottom ? 2 * line : 0);
      }
      await input.evaluate(el => { el.scrollTop = 11; });
      await page.waitForTimeout(300);
      expect(await input.evaluate(el => el.scrollTop)).toBe(11);
    });

    test("对话底色铺满视口，状态文字和退出按钮与输入区对齐", async ({ page }) => {
      await open(page);
      await startChat(page);
      const status = page.locator(".chat-status");
      await expect(status).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      const bar = await rect(status);
      expect(bar.left).toBe(0);
      expect(bar.width).toBe(device.viewport.width);
      const labelLeft = await page.getByText("韩语对话中").evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el.firstChild!);
        return range.getBoundingClientRect().left;
      });
      near(labelLeft, (await rect(page.locator(".input-shell"))).left);
      const exit = await rect(btn(page, "退出对话"));
      near(exit.right, (await rect(btn(page, "发送"))).right);
      expect(exit.height).toBeGreaterThanOrEqual(44);
    });

    test("清除密钥的两步按钮不重叠，在原位置连点两次不会清除", async ({ page }) => {
      await open(page);
      await btn(page, "密钥").click();
      const clear = btn(page, "清除这台设备上的密钥");
      await clear.click({ trial: true }); // 等待手机浮层滑入完成
      const original = await rect(clear);
      await clear.click();
      for (const name of ["取消", "确认清除"]) {
        const button = btn(page, name);
        await expect(button).toBeVisible();
        const next = await rect(button);
        const overlap = next.left < original.right && next.right > original.left &&
          next.top < original.bottom && next.bottom > original.top;
        expect(overlap, name + "与原按钮重叠 " + JSON.stringify({ original, next })).toBe(false);
      }
      await btn(page, "取消").click();
      await expect(clear).toBeVisible();
      expect(await rect(clear)).toEqual(original);
      const x = original.left + original.width / 2;
      const y = original.top + original.height / 2;
      await page.mouse.click(x, y);
      await page.waitForTimeout(50);
      await page.mouse.click(x, y);
      expect(await read(page, keyName)).toBe(key);
      await expect(page.getByPlaceholder("粘贴 Claude 密钥", { exact: true })).toBeHidden();
      await expect(field(page)).toBeVisible();
    });

    test("朗读提示条对齐输入行两端，上下间隔各 8 像素", async ({ page }) => {
      await open(page, { unsupported: true });
      await ask(page, "你好", "안녕");
      await btn(page, "朗读：안녕").click();
      const alert = await rect(page.getByRole("alert"));
      const shell = await rect(page.locator(".input-shell"));
      const send = await rect(btn(page, "发送"));
      near(alert.left, shell.left);
      near(alert.right, send.right);
      const divider = await page.locator("footer").evaluate(el => ({
        top: el.getBoundingClientRect().top, thickness: parseFloat(getComputedStyle(el).borderTopWidth),
      }));
      expect(divider.thickness).toBeGreaterThan(0);
      near(alert.top - divider.top - divider.thickness, 8);
      near(Math.min(shell.top, send.top) - alert.bottom, 8);
      const close = await rect(btn(page, "关闭提示"));
      expect(alert.right - close.right).toBeGreaterThanOrEqual(0);
      expect(alert.right - close.right).toBeLessThanOrEqual(8);
      expect((await rect(page.getByRole("alert").locator("p"))).right).toBeLessThanOrEqual(close.left);
    });
  });
}

test.describe("桌面自动换行", () => {
  test.use(desktop);
  test("1280 宽下文字恰好排满两行时保持两行高，多一个字才增至三行", async ({ page }) => {
    await open(page);
    const input = field(page);
    // 用同宽、无滚动条的独立输入框确定换行边界，避免用被测控件的行数推算期望值。
    const { line, full } = await input.evaluate(el => {
      const probe = el.cloneNode() as HTMLTextAreaElement;
      probe.rows = 1;
      probe.removeAttribute("placeholder");
      Object.assign(probe.style, {
        width: el.getBoundingClientRect().width + "px", height: "auto",
        position: "absolute", visibility: "hidden", overflow: "hidden",
      });
      el.after(probe);
      const line = probe.getBoundingClientRect().height;
      while (probe.scrollHeight <= 2 * line + 1 && probe.value.length < 500) probe.value += "字";
      const full = probe.value.slice(0, -1);
      probe.remove();
      return { line, full };
    });
    expect(full.length).toBeGreaterThan(0);
    expect(full.length).toBeLessThan(499);
    await input.fill(full);
    near((await rect(input)).height, 2 * line);
    near(await input.evaluate(el => el.scrollHeight), 2 * line);
    await input.fill(full + "字");
    near((await rect(input)).height, 3 * line);
  });
});

test.describe("横屏触屏", () => {
  test.use({ ...mobile, viewport: { width: 844, height: 360 } });
  test("360 高聚焦时隐藏顶栏、限制两行，失焦或高度超过 420 时恢复顶栏", async ({ page }) => {
    await open(page);
    await startChat(page);
    const topbar = page.locator(".topbar");
    const input = field(page);
    await expect(input).not.toBeFocused();
    await expect(topbar).toBeVisible();
    await input.tap();
    await expect(input).toBeFocused();
    await expect(topbar).toBeHidden();
    const line = (await rect(input)).height;
    await input.fill("一\n二\n三\n四\n五");
    expect((await rect(input)).height).toBeLessThanOrEqual(2 * line + 1);
    for (const item of [input, page.locator(".input-shell"), btn(page, "发送"), btn(page, "退出对话")]) {
      await expect(item).toBeVisible();
      await expect(item).toBeInViewport({ ratio: 1 });
    }
    await input.blur();
    await expect(topbar).toBeVisible();
    await input.focus();
    await expect(topbar).toBeHidden();
    for (const height of [420, 421]) {
      await page.setViewportSize({ width: 844, height });
      await expect(page.locator("#root")).toHaveCSS("height", height + "px");
      await expect(input).toBeFocused();
      if (height === 420) await expect(topbar).toBeHidden();
      else await expect(topbar).toBeVisible();
    }
  });
});

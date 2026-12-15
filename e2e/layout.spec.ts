import { expect, test, type Locator } from "@playwright/test";
import {
  ask, btn, bubbles, desktop, field, keyName, lastReply, mobile, modeBar, open, radio, read,
  speechEvent, speechLog, startChat,
} from "./app";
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

function parseRgb(color: string): [number, number, number] {
  const rgb = color.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  const srgb = color.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/);
  if (srgb) return [Number(srgb[1]) * 255, Number(srgb[2]) * 255, Number(srgb[3]) * 255];
  throw new Error("无法解析颜色：" + color);
}

function luminance([r, g, b]: [number, number, number]) {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(a: [number, number, number], b: [number, number, number]) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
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

  test("S1 390 宽下答疑比较两词回复的相邻行、空行段间与例句中文间距", async ({ page }) => {
    await open(page);
    await radio(page, "答疑").click();
    await ask(page, "정신和신경是类似的意思吗", [
      "정신 偏“神智、精力”，신경 偏“神经、在意”，平时用法差别很大。",
      "",
      "정신（汉字：精神）",
      "核心意思：清醒的状态、精力、专心的程度。",
      "常见搭配：정신 차리다（打起精神）、정신이 없다（忙得晕头转向）。",
      "",
      "신경（汉字：神经）",
      "核心意思：身体的神经，也指心里在意、操心。",
      "常见搭配：신경 쓰다（在意、上心）。",
      "",
      "요즘 너무 바빠서 정신이 없어요.",
      "最近太忙了，忙得晕头转向。",
      "",
      "그런 말은 신경 쓰지 마세요.",
      "那种话别放在心上。",
    ].join("\n"));
    const children = await lastReply(page).evaluate(el =>
      Array.from(el.children, child => {
        const { top, bottom } = child.getBoundingClientRect();
        return {
          gap: child.classList.contains("paragraph-gap"),
          kind: child.getAttribute("data-kind"),
          text: child.classList.contains("reply-text"),
          top,
          bottom,
        };
      }),
    );
    const adjacentGaps: number[] = [];
    const paragraphGaps: number[] = [];
    const exampleTextGaps: number[] = [];
    for (let i = 0; i < children.length; i++) {
      const current = children[i]!;
      if (current.gap) continue;
      const next = children[i + 1];
      if (!next) continue;
      if (next.gap) {
        const afterGap = children[i + 2]!;
        paragraphGaps.push(afterGap.top - current.bottom);
      } else if (current.kind === "example" && next.text) {
        exampleTextGaps.push(next.top - current.bottom);
      } else {
        adjacentGaps.push(next.top - current.bottom);
      }
    }
    expect(adjacentGaps.length).toBe(4);
    expect(paragraphGaps.length).toBe(4);
    expect(exampleTextGaps.length).toBe(2);
    for (const gap of adjacentGaps) near(gap, 8);
    for (const gap of paragraphGaps) near(gap, 22);
    for (const gap of exampleTextGaps) near(gap, 6);
  });

  test("S2 390 宽下单个行内按钮仅增高所在行，多排按钮边框间距不小于 8 且标点不在行首", async ({ page }) => {
    await open(page);
    const pureText = "这是一段用来测量手机宽度下纯中文自然折行高度的说明文字，用来确认普通中文段落每一行的实际行高是多少，再补几个字确保折成三行以上。";
    const mixedText = "这是一段用来测量手机宽度下混合段落行高的说明文字，前面先写够两整行纯中文内容用来核对不含按钮的折行行高，接着在中间只放一个韩文词 안녕하세요 按钮，后面再补够一整行以上的纯中文说明文字用来观察含按钮那一行的高度。";
    await ask(page, "对比行高", [pureText, "", mixedText].join("\n"));
    const paragraphs = lastReply(page).locator(".reply-text");
    await expect(paragraphs).toHaveCount(2);

    const measure = async (locator: Locator) => locator.evaluate(el => {
      const button = el.querySelector<HTMLElement>('button[data-kind="inline"]');
      const buttonRect = button?.getBoundingClientRect() ?? null;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      const lines: { top: number; bottom: number; mid: number; hasButton: boolean }[] = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.parentElement?.closest("button")) continue;
        const content = node.textContent ?? "";
        for (let i = 0; i < content.length; i++) {
          if (!content[i]!.trim()) continue;
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const { top, bottom } = range.getBoundingClientRect();
          const mid = (top + bottom) / 2;
          const existing = lines.find(line => top < line.mid && line.mid < bottom);
          if (!existing) {
            lines.push({
              top,
              bottom,
              mid,
              hasButton: buttonRect ? buttonRect.top < mid && mid < buttonRect.bottom : false,
            });
          } else {
            existing.top = Math.min(existing.top, top);
            existing.bottom = Math.max(existing.bottom, bottom);
            existing.mid = (existing.top + existing.bottom) / 2;
            if (buttonRect && buttonRect.top < existing.mid && existing.mid < buttonRect.bottom) {
              existing.hasButton = true;
            }
          }
        }
      }
      lines.sort((a, b) => a.mid - b.mid);
      return { height: el.getBoundingClientRect().height, lines, buttonHeight: buttonRect?.height ?? 0 };
    });

    const pure = await measure(paragraphs.nth(0));
    const mixed = await measure(paragraphs.nth(1));
    expect(pure.lines.length).toBeGreaterThanOrEqual(3);
    expect(mixed.lines.length).toBeGreaterThanOrEqual(4);
    expect(mixed.lines.filter(l => l.hasButton)).toHaveLength(1);

    const pureLineHeight = pure.height / pure.lines.length;
    near(pureLineHeight, 24);
    let plainPairs = 0;
    for (let i = 0; i < mixed.lines.length - 1; i++) {
      const a = mixed.lines[i]!;
      const b = mixed.lines[i + 1]!;
      if (!a.hasButton && !b.hasButton) {
        plainPairs++;
        near(b.mid - a.mid, pureLineHeight);
      }
    }
    expect(plainPairs).toBeGreaterThanOrEqual(1);
    const buttonLineHeight = mixed.height - (mixed.lines.length - 1) * pureLineHeight;
    expect(buttonLineHeight).toBeGreaterThan(pureLineHeight + 2);
    expect(buttonLineHeight).toBeGreaterThanOrEqual(mixed.buttonHeight);

    const multi = "数东西用固有数词 하나、둘、셋，后面接量词时变成 한、두、세。";
    await ask(page, "怎么数东西？", multi);
    const reply = lastReply(page);
    const buttonRects = await reply.locator('button[data-kind="inline"]').evaluateAll(nodes =>
      nodes.map(node => {
        const { top, bottom } = node.getBoundingClientRect();
        return { top, bottom, mid: (top + bottom) / 2 };
      }),
    );
    expect(buttonRects).toHaveLength(6);
    const rows: { top: number; bottom: number; mid: number }[][] = [];
    for (const item of buttonRects) {
      const row = rows.find(group => group.some(other => item.top < other.mid && other.mid < item.bottom));
      if (row) row.push(item);
      else rows.push([item]);
    }
    rows.sort((a, b) => a[0]!.mid - b[0]!.mid);
    expect(rows.length).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < rows.length - 1; i++) {
      const upperBottom = Math.max(...rows[i]!.map(r => r.bottom));
      const lowerTop = Math.min(...rows[i + 1]!.map(r => r.top));
      expect(lowerTop - upperBottom).toBeGreaterThanOrEqual(8);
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

  test("L2 例句与主句的朗读属性、计算样式与最小高度", async ({ page }) => {
    await open(page);
    await radio(page, "答疑").click();
    const mainSentence = "이 앱 너무 재밌어요.";
    const exampleSentence = "이 앱 진짜 재밌어.";
    await ask(page, "这个软件好好玩 怎么说", [
      mainSentence,
      "",
      "对朋友可以说：",
      exampleSentence,
    ].join("\n"));
    const blockBtn = lastReply(page).locator('button[data-kind="block"]');
    const exampleBtn = lastReply(page).locator('button[data-kind="example"]');
    await expect(blockBtn).toHaveText(mainSentence);
    await expect(blockBtn).toHaveCSS("font-size", "22px");
    await expect(exampleBtn).toHaveText(exampleSentence);
    await expect(exampleBtn).toHaveAttribute("lang", "ko");
    await expect(exampleBtn).toHaveAttribute("aria-label", "朗读：" + exampleSentence);
    await expect(exampleBtn).toHaveAttribute("aria-pressed", "false");
    await expect(exampleBtn).toHaveCSS("font-size", "17px");
    await expect(exampleBtn).toHaveCSS("font-weight", "600");
    await expect(exampleBtn).toHaveCSS("word-break", "keep-all");
    await expect(exampleBtn).toHaveCSS("min-height", "44px");
    expect((await rect(exampleBtn)).height).toBeGreaterThanOrEqual(44);
    await exampleBtn.click();
    await speechEvent(page, "start");
    expect((await speechLog(page)).calls.at(-1)).toBe(exampleSentence);
    await expect(exampleBtn).toHaveAttribute("aria-pressed", "true");
    await speechEvent(page, "end");
    await expect(exampleBtn).toHaveAttribute("aria-pressed", "false");
  });

  test("G/N1 390 宽下仅韩文紧跟全角或半角冒号的词条行带 entry 且续行缩进 12，普通说明句与括号说明不缩进", async ({ page }) => {
    await open(page);
    await radio(page, "答疑").click();
    await ask(page, "讲一下这句的用法", [
      "这句把 재미있어요 缩成了口语里更常用的 재밌어요，语气轻松自然。",
      "",
      "앱：应用、软件（来自英文 app，日常几乎都说这个）。",
      "너무：非常、好……（原意是“太”，口语里夸东西很常用）。",
      "재밌어요：好玩、有趣，原形是 재미있다。",
      "앱:应用",
      "앱:应用、软件（来自英文 app，日常几乎都说这个）。",
      "",
      "정신 偏“神智、精力”，신경 偏“神经、在意”，平时用法差别很大。",
      "재밌어요 是 재미있어요 的口语缩略，语气轻松。",
      "정신（汉字：精神）",
      "정신（汉字：精神，常用来指头脑清醒的状态、精力和注意力集中的程度）",
    ].join("\n"));

    const rows = lastReply(page).locator(".reply-text");
    await expect(rows).toHaveCount(10);

    for (const i of [1, 2, 3, 4, 5]) {
      await expect(rows.nth(i), `第 ${i} 行应带 .entry`).toHaveClass(/\bentry\b/);
    }
    for (const i of [0, 6, 7, 8, 9]) {
      await expect(rows.nth(i), `第 ${i} 行不应带 .entry`).not.toHaveClass(/\bentry\b/);
    }

    const measureLineLefts = (locator: Locator) => locator.evaluate(el => {
      const items: { left: number; top: number; bottom: number; mid: number }[] = [];
      const range = document.createRange();
      for (const child of el.childNodes) {
        if (child instanceof HTMLElement && child.classList.contains("inline-group")) {
          const { left, top, bottom } = child.getBoundingClientRect();
          items.push({ left, top, bottom, mid: (top + bottom) / 2 });
          continue;
        }
        const nodes: Node[] = [];
        if (child.nodeType === Node.TEXT_NODE) {
          nodes.push(child);
        } else {
          const walker = document.createTreeWalker(child, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
        }
        for (const node of nodes) {
          const text = node.textContent ?? "";
          for (let i = 0; i < text.length; i++) {
            if (!text[i]!.trim()) continue;
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            const { left, top, bottom } = range.getBoundingClientRect();
            items.push({ left, top, bottom, mid: (top + bottom) / 2 });
          }
        }
      }
      const lines: { top: number; bottom: number; mid: number; left: number }[] = [];
      for (const item of items) {
        const line = lines.find(g => item.top < g.mid && g.mid < item.bottom);
        if (!line) {
          lines.push({ top: item.top, bottom: item.bottom, mid: item.mid, left: item.left });
        } else {
          line.top = Math.min(line.top, item.top);
          line.bottom = Math.max(line.bottom, item.bottom);
          line.mid = (line.top + line.bottom) / 2;
          line.left = Math.min(line.left, item.left);
        }
      }
      lines.sort((a, b) => a.mid - b.mid);
      return lines.map(line => line.left);
    });

    const firstRowLines = await measureLineLefts(rows.nth(0));
    expect(firstRowLines.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < firstRowLines.length; i++) {
      near(firstRowLines[i]! - firstRowLines[0]!, 0);
    }

    // 带 .entry 且折行的词条：首行左对齐，续行缩进 12 像素
    for (const rowIndex of [1, 2, 3, 5]) {
      const lineLefts = await measureLineLefts(rows.nth(rowIndex));
      expect(lineLefts.length, `第 ${rowIndex} 行应折行`).toBeGreaterThanOrEqual(2);
      near(lineLefts[0]!, firstRowLines[0]!);
      for (let i = 1; i < lineLefts.length; i++) {
        near(lineLefts[i]! - lineLefts[0]!, 12);
      }
    }
    // 短半角冒号词条「앱:应用」同样具备 .entry 样式且首行对齐
    await expect(rows.nth(4)).toHaveCSS("padding-inline-start", "12px");
    await expect(rows.nth(4)).toHaveCSS("text-indent", "-12px");
    near((await measureLineLefts(rows.nth(4)))[0]!, firstRowLines[0]!);

    // 不带 .entry 的普通说明句与括号说明：折行后续行缩进为 0
    for (const rowIndex of [6, 7, 9]) {
      const lineLefts = await measureLineLefts(rows.nth(rowIndex));
      expect(lineLefts.length, `第 ${rowIndex} 行应折行`).toBeGreaterThanOrEqual(2);
      near(lineLefts[0]!, firstRowLines[0]!);
      for (let i = 1; i < lineLefts.length; i++) {
        near(lineLefts[i]! - lineLefts[0]!, 0);
      }
    }
    // 短括号说明「정신（汉字：精神）」不带 .entry，无缩进
    await expect(rows.nth(8)).toHaveCSS("padding-inline-start", "0px");
    await expect(rows.nth(8)).toHaveCSS("text-indent", "0px");
    near((await measureLineLefts(rows.nth(8)))[0]!, firstRowLines[0]!);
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

    test("S3 切换条铺满视口，切换槽、退出对话与输入区对齐且点按高度不小于 40", async ({ page }) => {
      await open(page);
      const bar = modeBar(page);
      const slot = page.locator(".mode-switch");
      const shell = page.locator(".input-shell");
      for (const target of ["实战", "答疑"] as const) {
        await radio(page, target).click();
        const barRect = await rect(bar);
        expect(barRect.left).toBe(0);
        expect(barRect.width).toBe(device.viewport.width);
        near(barRect.height, 42);
        near((await rect(slot)).left, (await rect(shell)).left);
        expect((await rect(radio(page, "实战"))).height).toBeGreaterThanOrEqual(40);
        expect((await rect(radio(page, "答疑"))).height).toBeGreaterThanOrEqual(40);
      }
      await radio(page, "实战").click();
      await startChat(page);
      const chatBar = await rect(bar);
      expect(chatBar.left).toBe(0);
      expect(chatBar.width).toBe(device.viewport.width);
      near(chatBar.height, 42);
      near((await rect(slot)).left, (await rect(shell)).left);
      const exit = await rect(btn(page, "退出对话"));
      near(exit.right, (await rect(btn(page, "发送"))).right);
      expect(exit.height).toBeGreaterThanOrEqual(40);
      expect((await rect(radio(page, "实战"))).height).toBeGreaterThanOrEqual(40);
      expect((await rect(radio(page, "答疑"))).height).toBeGreaterThanOrEqual(40);
    });

    test("X2 讲一下用法位于韩文块正下方、靠左，文字左缘与韩文块对齐且高不小于 38", async ({ page }) => {
      await open(page);
      await ask(page, "这个软件好好玩", "이 앱 너무 재밌어요.");
      const blockRect = await rect(lastReply(page).locator('button[data-kind="block"]'));
      const explain = lastReply(page).locator("button.explain");
      await expect(explain).toBeVisible();
      const explainRect = await rect(explain);
      expect(explainRect.top).toBeGreaterThanOrEqual(blockRect.bottom);
      near(explainRect.top - blockRect.bottom, 8);
      expect(explainRect.height).toBeGreaterThanOrEqual(38);
      expect(explainRect.right).toBeLessThan(blockRect.right);
      const textLeft = await explain.evaluate(el => {
        const node = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()!;
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getBoundingClientRect().left;
      });
      near(textLeft, blockRect.left);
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

    test("S3 朗读提示条位于切换条上方，对齐输入行两端，与分割线和切换条各隔 8 像素", async ({ page }) => {
      await open(page, { unsupported: true });
      await ask(page, "你好", "안녕");
      await btn(page, "朗读：안녕").click();
      const alertEl = page.getByRole("alert");
      const footerEl = page.locator("footer");
      const barEl = modeBar(page);
      await expect(footerEl).toHaveCSS("border-top-width", "1px");
      await expect(barEl).toHaveCSS("border-top-width", "0px");
      for (const side of ["top", "right", "bottom", "left"] as const) {
        await expect(alertEl).toHaveCSS(`border-${side}-width`, "1px");
      }
      const alert = await rect(alertEl);
      const footer = await rect(footerEl);
      const shell = await rect(page.locator(".input-shell"));
      const send = await rect(btn(page, "发送"));
      const bar = await rect(barEl);
      near(alert.left, shell.left);
      near(alert.right, send.right);
      near(alert.top - (footer.top + 1), 8);
      near(bar.top - alert.bottom, 8);
      const close = await rect(btn(page, "关闭提示"));
      expect(alert.right - close.right).toBeGreaterThanOrEqual(0);
      expect(alert.right - close.right).toBeLessThanOrEqual(8);
      expect((await rect(alertEl.locator("p"))).right).toBeLessThanOrEqual(close.left);
    });

    test("F 三种状态下朗读提示条在切换条之前、各隔 8 像素、对齐输入行，关闭后切换条紧贴输入行", async ({ page }) => {
      await open(page, { unsupported: true });
      await ask(page, "你好", "안녕");

      const verifyAlertAndDismiss = async (expectedMode: "practice" | "ask" | "chat", triggerName: string) => {
        const barEl = modeBar(page);
        await expect(barEl).toHaveAttribute("data-mode", expectedMode);
        await btn(page, triggerName).click();

        const alertArea = page.locator(".speech-alert-area");
        const alertEl = alertArea.getByRole("alert");
        const footerEl = page.locator("footer");
        const composerArea = page.locator(".composer-area");
        await expect(alertEl).toBeVisible();

        const beforeModeBar = await page.evaluate(() => {
          const area = document.querySelector(".speech-alert-area")!;
          const bar = document.querySelector(".mode-bar")!;
          return !!(area.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING);
        });
        expect(beforeModeBar).toBe(true);

        await expect(footerEl).toHaveCSS("border-top-width", "1px");
        await expect(barEl).toHaveCSS("border-top-width", "0px");
        for (const side of ["top", "right", "bottom", "left"] as const) {
          await expect(alertEl).toHaveCSS(`border-${side}-width`, "1px");
        }

        const alertRect = await rect(alertEl);
        const footerRect = await rect(footerEl);
        const barRect = await rect(barEl);
        const shellRect = await rect(page.locator(".input-shell"));
        const sendRect = await rect(btn(page, "发送"));
        near(alertRect.top - (footerRect.top + 1), 8);
        near(barRect.top - alertRect.bottom, 8);
        near(alertRect.left, shellRect.left);
        near(alertRect.right, sendRect.right);

        await btn(page, "关闭提示").click();
        await expect(alertEl).toHaveCount(0);
        await expect(alertArea).toHaveCount(0);
        await expect(footerEl).toHaveCSS("border-top-width", "0px");
        await expect(barEl).toHaveCSS("border-top-width", "1px");
        near((await rect(composerArea)).top - (await rect(barEl)).bottom, 0);
      };

      await verifyAlertAndDismiss("practice", "朗读：안녕");
      await radio(page, "答疑").click();
      await verifyAlertAndDismiss("ask", "朗读：안녕");
      await radio(page, "实战").click();
      await startChat(page);
      await verifyAlertAndDismiss("chat", "朗读：잘 지내요?");
    });

    test("I 例句块到下一行中文间距为 6 像素", async ({ page }) => {
      await open(page);
      await radio(page, "答疑").click();
      await ask(page, "정신 怎么用", [
        "정신 偏“神智、精力”。",
        "",
        "요즘 너무 바빠서 정신이 없어요.",
        "最近太忙了，忙得晕头转向。",
      ].join("\n"));
      const exampleBtn = lastReply(page).locator('button[data-kind="example"]');
      await expect(exampleBtn).toHaveText("요즘 너무 바빠서 정신이 없어요.");
      const chineseLine = lastReply(page).locator(".reply-text").last();
      await expect(chineseLine).toHaveText("最近太忙了，忙得晕头转向。");
      near((await rect(chineseLine)).top - (await rect(exampleBtn)).bottom, 6);
    });

    test("J 行内韩文按钮右缘到紧跟全角标点字框左缘间隙不超过 1 且标点不在朗读名内", async ({ page }) => {
      await open(page);
      await radio(page, "答疑").click();
      const text = "앱：应用，常用 너무，原形（재미있다），口语说 재밌어요。";
      await ask(page, "讲一下重点词", text);
      const buttons = lastReply(page).locator('button[data-kind="inline"]');
      const words = ["앱", "너무", "재미있다", "재밌어요"];
      await expect(buttons).toHaveText(words);
      const results = await buttons.evaluateAll(nodes => nodes.map(button => {
        const next = button.nextSibling!;
        const range = document.createRange();
        range.setStart(next, 0);
        range.setEnd(next, 1);
        const markRect = range.getBoundingClientRect();
        return {
          mark: range.toString(),
          markLeft: markRect.left,
          buttonRight: button.getBoundingClientRect().right,
        };
      }));
      expect(results.map(r => r.mark)).toEqual(["：", "，", "）", "。"]);
      for (const [i, { markLeft, buttonRight }] of results.entries()) {
        const label = await buttons.nth(i).getAttribute("aria-label");
        expect(label).toBe("朗读：" + words[i]);
        expect(label).not.toMatch(/[，。）]/);
        expect(label!.slice("朗读：".length)).not.toContain("：");
        near(markLeft, buttonRight);
      }
    });

    test("N5 行内韩文按钮与相邻汉字留统一空格、贴紧标点、行首对齐、读屏名纯净及小标签冒号回归", async ({ page }) => {
      await open(page);
      await radio(page, "答疑").click();
      const line1 = "第一句里的정신이 없다表示忙乱，第二句里的 정신 차리다 表示打起精神。";
      const line2 = "재밌어요是재미있다（有趣）的口语缩略形式재밌다，加上해요体的어요。";
      const line3 = "常见搭配：정신 차리다（打起精神）、정신이 없다（忙得晕头转向）。";
      const line4 = "加上해요体的어요。";
      await ask(page, "讲一下这两个词和缩略", [line1, line2, line3, line4].join("\n"));

      const rows = lastReply(page).locator(".reply-text");
      await expect(rows).toHaveCount(4);

      type Neighbor = {
        char: string;
        between: string;
        gap: number;
        sameLine: boolean;
      };
      type ButtonMeasure = {
        text: string;
        ariaLabel: string | null;
        left: number;
        right: number;
        top: number;
        bottom: number;
        prev: Neighbor | null;
        next: Neighbor | null;
      };
      const measureRow = (locator: Locator) => locator.evaluate(el => {
        type Token =
          | { kind: "button"; text: string; ariaLabel: string | null; rect: DOMRect }
          | { kind: "char"; char: string; rect: DOMRect }
          | { kind: "ws"; text: string };
        const tokens: Token[] = [];
        const range = document.createRange();
        const walk = (node: Node) => {
          if (node instanceof HTMLButtonElement && node.dataset.kind === "inline") {
            tokens.push({
              kind: "button",
              text: node.textContent ?? "",
              ariaLabel: node.getAttribute("aria-label"),
              rect: node.getBoundingClientRect(),
            });
            return;
          }
          if (node.nodeType === Node.TEXT_NODE) {
            const text = node.textContent ?? "";
            for (let i = 0; i < text.length; i++) {
              const ch = text[i]!;
              if (!ch.trim()) {
                tokens.push({ kind: "ws", text: ch });
                continue;
              }
              range.setStart(node, i);
              range.setEnd(node, i + 1);
              tokens.push({ kind: "char", char: ch, rect: range.getBoundingClientRect() });
            }
            return;
          }
          for (const child of node.childNodes) walk(child);
        };
        walk(el);

        const sameLine = (a: DOMRect, b: DOMRect) => Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top);
        const buttons: ButtonMeasure[] = [];
        for (let i = 0; i < tokens.length; i++) {
          const token = tokens[i]!;
          if (token.kind !== "button") continue;

          let prevBetween = "";
          let prevToken: Extract<Token, { kind: "char" }> | null = null;
          for (let j = i - 1; j >= 0; j--) {
            const t = tokens[j]!;
            if (t.kind === "ws") { prevBetween = t.text + prevBetween; continue; }
            if (t.kind === "char") prevToken = t;
            break;
          }

          let nextBetween = "";
          let nextToken: Extract<Token, { kind: "char" }> | null = null;
          for (let j = i + 1; j < tokens.length; j++) {
            const t = tokens[j]!;
            if (t.kind === "ws") { nextBetween += t.text; continue; }
            if (t.kind === "char") nextToken = t;
            break;
          }

          buttons.push({
            text: token.text,
            ariaLabel: token.ariaLabel,
            left: token.rect.left,
            right: token.rect.right,
            top: token.rect.top,
            bottom: token.rect.bottom,
            prev: prevToken ? {
              char: prevToken.char,
              between: prevBetween,
              gap: token.rect.left - prevToken.rect.right,
              sameLine: sameLine(prevToken.rect, token.rect),
            } : null,
            next: nextToken ? {
              char: nextToken.char,
              between: nextBetween,
              gap: nextToken.rect.left - token.rect.right,
              sameLine: sameLine(token.rect, nextToken.rect),
            } : null,
          });
        }
        return { rowLeft: el.getBoundingClientRect().left, buttons };
      });

      const r1 = await measureRow(rows.nth(0));
      const r2 = await measureRow(rows.nth(1));
      const r3 = await measureRow(rows.nth(2));
      const r4 = await measureRow(rows.nth(3));

      expect(r1.buttons.map(b => b.text)).toEqual(["정신이 없다", "정신 차리다"]);
      expect(r2.buttons.map(b => b.text)).toEqual(["재밌어요", "재미있다", "재밌다", "해요", "어요"]);
      expect(r3.buttons.map(b => b.text)).toEqual(["정신 차리다", "정신이 없다"]);
      expect(r4.buttons.map(b => b.text)).toEqual(["해요", "어요"]);

      for (const b of [...r1.buttons, ...r2.buttons, ...r3.buttons, ...r4.buttons]) {
        expect(b.ariaLabel).toBe("朗读：" + b.text);
      }

      // 空格在 .inline-group 外面，不进入按钮组首尾或朗读内容
      const groupTexts = await lastReply(page).locator(".inline-group").evaluateAll(nodes =>
        nodes.map(node => node.textContent ?? ""),
      );
      expect(groupTexts.length).toBe(11);
      for (const text of groupTexts) {
        expect(text).toBe(text.trim());
      }
      const noSpaceBtn = rows.nth(0).locator('button[data-kind="inline"]').first();
      await noSpaceBtn.click();
      await speechEvent(page, "start");
      expect((await speechLog(page)).calls.at(-1)).toBe("정신이 없다");
      await speechEvent(page, "end");

      const [b1NoSpace, b1Spaced] = r1.buttons as [ButtonMeasure, ButtonMeasure];
      const [b2Start, b2Paren, b2Comma, b2Haeyo, b2Eoyo] = r2.buttons as [
        ButtonMeasure, ButtonMeasure, ButtonMeasure, ButtonMeasure, ButtonMeasure,
      ];
      const [b4Haeyo, b4Eoyo] = r4.buttons as [ButtonMeasure, ButtonMeasure];

      // 原文有空格的参考间隙（정신 차리다 两侧）
      expect(b1Spaced.prev?.char).toBe("的");
      expect(b1Spaced.next?.char).toBe("表");
      expect(b1Spaced.prev!.between).toBe(" ");
      expect(b1Spaced.next!.between).toBe(" ");
      expect(b1Spaced.prev!.sameLine, "정신 차리다 左侧应与汉字同行").toBe(true);
      expect(b1Spaced.next!.sameLine, "정신 차리다 右侧应与汉字同行").toBe(true);
      const refLeft = b1Spaced.prev!.gap;
      const refRight = b1Spaced.next!.gap;
      expect(refLeft).toBeGreaterThanOrEqual(2);
      expect(refRight).toBeGreaterThanOrEqual(2);
      near(refLeft, refRight);

      const assertHanziGap = (label: string, neighbor: Neighbor | null, expectedChar: string) => {
        expect(neighbor?.char, label).toBe(expectedChar);
        expect(neighbor!.between, label + " 应恰好为一个普通空格").toBe(" ");
        expect(neighbor!.sameLine, label + " 应与相邻汉字同行").toBe(true);
        expect(neighbor!.gap, label + " 间隙应 >= 2").toBeGreaterThanOrEqual(2);
        near(neighbor!.gap, refLeft);
        near(neighbor!.gap, refRight);
      };

      // 原文没空格的各侧与参考空格间隙相差 <= 1 且都 >= 2
      assertHanziGap("정신이 없다 左侧", b1NoSpace.prev, "的");
      assertHanziGap("정신이 없다 右侧", b1NoSpace.next, "表");
      assertHanziGap("재밌어요 右侧", b2Start.next, "是");
      assertHanziGap("재미있다 左侧", b2Paren.prev, "是");
      assertHanziGap("재밌다 左侧", b2Comma.prev, "式");
      assertHanziGap("해요 右侧", b2Haeyo.next, "体");
      assertHanziGap("어요 左侧", b2Eoyo.prev, "的");

      // 해요 左侧在 1280 宽下恰好位于行尾折行边界：同行时直接测间隙；折行时确认空格在节点里、按钮紧贴新行行首，并用同内容短行测像素间隙
      expect(b2Haeyo.prev?.char).toBe("上");
      expect(b2Haeyo.prev!.between).toBe(" ");
      if (b2Haeyo.prev!.sameLine) {
        assertHanziGap("해요 左侧", b2Haeyo.prev, "上");
      } else {
        near(b2Haeyo.left, r2.rowLeft);
      }
      assertHanziGap("短行 해요 左侧", b4Haeyo.prev, "上");
      assertHanziGap("短行 해요 右侧", b4Haeyo.next, "体");
      assertHanziGap("短行 어요 左侧", b4Eoyo.prev, "的");

      // 紧挨标点（（、，、。）间隙 <= 1
      const punctGaps: [string, Neighbor | null, string][] = [
        ["재미있다 右侧（", b2Paren.next, "（"],
        ["재밌다 右侧，", b2Comma.next, "，"],
        ["어요 右侧。", b2Eoyo.next, "。"],
      ];
      for (const [label, neighbor, expectedChar] of punctGaps) {
        expect(neighbor?.char, label).toBe(expectedChar);
        expect(neighbor!.between, label + " 与标点间不应有空格").toBe("");
        expect(neighbor!.sameLine, label + " 应与按钮同行").toBe(true);
        expect(Math.abs(neighbor!.gap), label + ` 实际间隙 ${neighbor!.gap}`).toBeLessThanOrEqual(1);
      }

      // 行首 재밌어요 左边缘与行文字起始位置对齐（偏差 <= 1）
      expect(b2Start.prev).toBeNull();
      near(b2Start.left, r2.rowLeft);
      near(b2Start.left, r1.rowLeft);

      // 回归：常见搭配：仍在 span.secondary 里，冒号与第一个按钮之间间隙 <= 1
      const tag = rows.nth(2).locator("span.secondary");
      await expect(tag).toHaveCount(1);
      await expect(tag).toHaveText("常见搭配：");
      expect(await rows.nth(2).evaluate(el => el.firstChild === el.querySelector("span.secondary"))).toBe(true);
      const b3First = r3.buttons[0]!;
      expect(b3First.prev?.char).toBe("：");
      expect(b3First.prev!.between).toBe("");
      expect(b3First.prev!.sameLine).toBe(true);
      expect(Math.abs(b3First.prev!.gap), `冒号与首按钮间隙 ${b3First.prev!.gap}`).toBeLessThanOrEqual(1);
    });

    test("T3 实战检查结果不显示空行，多说法与答疑回复保留空行", async ({ page }) => {
      await open(page);
      await ask(page, "오늘 날씨가 좋아 这句对吗", [
        "说得对。",
        "",
        "오늘 날씨가 좋아.",
        "",
        "意思：今天天气很好。",
      ].join("\n"));
      await ask(page, "오늘 날씨가 좋아 这句对吗", [
        "说得对。",
        "오늘 날씨가 좋아.",
        "意思：今天天气很好。",
      ].join("\n"));

      const withBlank = page.locator(".reply").nth(0);
      const withoutBlank = page.locator(".reply").nth(1);
      await expect(withBlank.locator(".paragraph-gap")).toHaveCount(0);
      await expect(withoutBlank.locator(".paragraph-gap")).toHaveCount(0);
      await expect(withBlank.locator('button[data-kind="block"]')).toHaveText(["오늘 날씨가 좋아."]);
      await expect(withoutBlank.locator('button[data-kind="block"]')).toHaveText(["오늘 날씨가 좋아."]);

      const measureCard = (locator: Locator) => locator.evaluate(el => {
        const card = el.getBoundingClientRect();
        const rows = Array.from(el.children, child => {
          const box = child.getBoundingClientRect();
          return {
            top: box.top - card.top,
            bottom: box.bottom - card.top,
            height: box.height,
          };
        });
        return { height: card.height, rows };
      });

      const a = await measureCard(withBlank);
      const b = await measureCard(withoutBlank);
      near(a.height, b.height);
      expect(a.rows.length).toBe(3);
      expect(b.rows.length).toBe(3);
      for (let i = 0; i < a.rows.length; i++) {
        near(a.rows[i]!.top, b.rows[i]!.top);
        near(a.rows[i]!.bottom, b.rows[i]!.bottom);
      }

      // 反例 1：实战「还有别的说法吗」三种说法，空行段距保留
      await ask(page, "밥 먹었어요 还有别的说法吗", [
        "常用的还有这几个：",
        "",
        "식사하셨어요?",
        "对长辈、上司或客人说，更礼貌。",
        "",
        "밥 먹었어?",
        "对朋友、晚辈说，是半语。",
        "",
        "점심 드셨어요?",
        "直接问具体哪一顿，礼貌说法。",
      ].join("\n"));
      const multiReply = lastReply(page);
      expect(await multiReply.locator(".paragraph-gap").count()).toBeGreaterThan(0);
      await expect(multiReply.locator(".paragraph-gap")).toHaveCount(3);

      // 反例 2：答疑回复的空行保留
      await radio(page, "答疑").click();
      await ask(page, "오늘 날씨가 좋아 这句对吗", [
        "说得对。",
        "",
        "오늘 날씨가 좋아.",
        "",
        "意思：今天天气很好。",
      ].join("\n"));
      const askReply = lastReply(page);
      expect(await askReply.locator(".paragraph-gap").count()).toBeGreaterThan(0);
      await expect(askReply.locator(".paragraph-gap")).toHaveCount(2);
    });

    for (const colorScheme of ["light", "dark"] as const) {
      test("H " + colorScheme + " 模式下行首小标签样式、颜色及非标签反例", async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        await open(page);
        await radio(page, "答疑").click();

        const secondaryColor = colorScheme === "light" ? "rgb(91, 100, 114)" : "rgb(156, 163, 175)";
        const bodyColor = colorScheme === "light" ? "rgb(31, 41, 55)" : "rgb(229, 231, 235)";

        const positives = [
          ["意思：今天天气很好。", "意思："],
          ["核心意思：清醒的状态、精力。", "核心意思："],
          ["常见搭配：정신 차리다（打起精神）。", "常见搭配："],
          ["更自然的说法：오늘 날씨가 좋아요.", "更自然的说法："],
        ] as const;
        const negatives = [
          ["要改一下：", "要改一下："],
          ["说得对。", "说得对。"],
          ["没错，口语更常说：", "没错，口语更常说："],
          ["注：别弄混。", "注：别弄混。"],
          ["一二三四五六七八：说明内容。", "一二三四五六七八：说明内容。"],
          ["意思:今天天气很好。", "意思:今天天气很好。"],
          ["韩文안녕：说明内容。", "韩文 안녕：说明内容。"],
          ["意思、说明：今天天气很好。", "意思、说明：今天天气很好。"],
          ["（意思：今天天气很好。）", "（意思：今天天气很好。）"],
        ] as const;

        await ask(page, "测试小标签", [...positives.map(([line]) => line), ...negatives.map(([line]) => line)].join("\n"));
        const rows = lastReply(page).locator(".reply-text");
        await expect(rows).toHaveCount(positives.length + negatives.length);

        for (const [i, [line, label]] of positives.entries()) {
          const row = rows.nth(i);
          expect(await row.textContent()).toBe(line);
          const tag = row.locator("span.secondary");
          await expect(tag).toHaveCount(1);
          await expect(tag).toHaveText(label);
          expect(await row.evaluate(el => el.firstChild === el.querySelector("span.secondary"))).toBe(true);
          await expect(tag).toHaveCSS("color", secondaryColor);
          await expect(row).toHaveCSS("color", bodyColor);
          await expect(tag.locator("button")).toHaveCount(0);
        }

        for (const [offset, [line, expectedText]] of negatives.entries()) {
          const row = rows.nth(positives.length + offset);
          expect(await row.textContent()).toBe(expectedText);
          await expect(row.locator("span.secondary"), line + " 不应有 span.secondary").toHaveCount(0);
          await expect(row).toHaveCSS("color", bodyColor);
        }
      });

      test("T4 " + colorScheme + " 模式下页脚整块同色、顶部分割线、内部无分割无间隙与输入框边框对比度", async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        await open(page, { unsupported: true });
        await ask(page, "你好", "안녕");

        const expectedBg = colorScheme === "light"
          ? { practice: "rgb(255, 255, 255)", ask: "rgb(238, 244, 255)", chat: "rgb(236, 253, 245)" }
          : { practice: "rgb(26, 30, 36)", ask: "rgb(27, 39, 58)", chat: "rgb(15, 41, 34)" };

        const footerEl = page.locator("footer");
        const barEl = modeBar(page);
        const composerArea = page.locator(".composer-area");
        const alertArea = page.locator(".speech-alert-area");
        const shell = page.locator(".input-shell");

        const checkInputBorderContrast = async (expectedFooterColor: string) => {
          await field(page).blur();
          const borderColor = await shell.evaluate(el => getComputedStyle(el).borderTopColor);
          for (const side of ["top", "right", "bottom", "left"] as const) {
            await expect(shell).toHaveCSS(`border-${side}-width`, "1px");
          }
          const ratio = contrastRatio(parseRgb(borderColor), parseRgb(expectedFooterColor));
          expect(ratio, `${colorScheme} 下输入框边框 ${borderColor} 与页脚底色 ${expectedFooterColor} 对比度 ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(3);
        };

        const verifyMode = async (mode: "practice" | "ask" | "chat", triggerName: string) => {
          const color = expectedBg[mode];
          await expect(barEl).toHaveAttribute("data-mode", mode);

          // 无朗读提示条：页脚顶边 1 像素在切换条上，切换条与输入区同色、无分割线、无间隙
          await expect(alertArea).toHaveCount(0);
          await expect(footerEl).toHaveCSS("background-color", color);
          await expect(barEl).toHaveCSS("background-color", color);
          await expect(composerArea).toHaveCSS("background-color", color);
          await expect(footerEl).toHaveCSS("border-top-width", "0px");
          await expect(barEl).toHaveCSS("border-top-width", "1px");
          await expect(barEl).toHaveCSS("border-bottom-width", "0px");
          await expect(composerArea).toHaveCSS("border-top-width", "0px");
          near((await rect(barEl)).top, (await rect(footerEl)).top);
          near((await rect(composerArea)).top - (await rect(barEl)).bottom, 0);
          if (mode !== "practice") await checkInputBorderContrast(color);

          // 有朗读提示条：页脚顶边 1 像素在 footer 上，提示条区域、切换条与输入区同色、内部无分割线无间隙
          await btn(page, triggerName).click();
          await expect(alertArea).toBeVisible();
          await expect(footerEl).toHaveCSS("background-color", color);
          await expect(alertArea).toHaveCSS("background-color", color);
          await expect(barEl).toHaveCSS("background-color", color);
          await expect(composerArea).toHaveCSS("background-color", color);
          await expect(footerEl).toHaveCSS("border-top-width", "1px");
          await expect(alertArea).toHaveCSS("border-top-width", "0px");
          await expect(alertArea).toHaveCSS("border-bottom-width", "0px");
          await expect(barEl).toHaveCSS("border-top-width", "0px");
          await expect(barEl).toHaveCSS("border-bottom-width", "0px");
          await expect(composerArea).toHaveCSS("border-top-width", "0px");
          near((await rect(alertArea)).top, (await rect(footerEl)).top + 1);
          near((await rect(barEl)).top - (await rect(alertArea)).bottom, 0);
          near((await rect(composerArea)).top - (await rect(barEl)).bottom, 0);
          if (mode !== "practice") await checkInputBorderContrast(color);

          await btn(page, "关闭提示").click();
          await expect(alertArea).toHaveCount(0);
        };

        await verifyMode("practice", "朗读：안녕");
        await radio(page, "答疑").click();
        await verifyMode("ask", "朗读：안녕");
        await radio(page, "实战").click();
        await startChat(page);
        await verifyMode("chat", "朗读：잘 지내요?");
      });

      test("L " + colorScheme + " 模式下三种状态切换槽底色、选中项底色、文字色、内描边与对比度", async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        await open(page);
        const barEl = modeBar(page);
        const slot = page.locator(".mode-switch");
        const selectedSpan = slot.locator('[aria-checked="true"] span');

        const verifyState = async (expectedMode: "practice" | "ask" | "chat", darkSelectedBg: string) => {
          await expect(barEl).toHaveAttribute("data-mode", expectedMode);
          if (colorScheme === "dark") {
            await expect(slot).toHaveCSS("background-color", "rgba(0, 0, 0, 0.28)");
            await expect(selectedSpan).toHaveCSS("background-color", darkSelectedBg);
            await expect(selectedSpan).toHaveCSS("box-shadow", "rgba(255, 255, 255, 0.08) 0px 0px 0px 1px inset");
            if (expectedMode === "ask") {
              const askRadio = radio(page, "答疑");
              const practiceRadio = radio(page, "实战");
              await expect(askRadio).toHaveCSS("color", "rgb(147, 197, 253)");
              const askColor = parseRgb(await askRadio.evaluate(el => getComputedStyle(el).color));
              const selectedBg = parseRgb(await selectedSpan.evaluate(el => getComputedStyle(el).backgroundColor));
              const practiceColor = parseRgb(await practiceRadio.evaluate(el => getComputedStyle(el).color));
              expect(contrastRatio(askColor, selectedBg)).toBeGreaterThanOrEqual(4.5);
              expect(luminance(askColor)).toBeGreaterThan(luminance(practiceColor));
            }
          } else {
            await expect(selectedSpan).toHaveCSS("background-color", "rgb(255, 255, 255)");
            await expect(selectedSpan).toHaveCSS("box-shadow", "none");
          }
        };

        await verifyState("practice", "rgb(46, 54, 66)");
        await radio(page, "答疑").click();
        await verifyState("ask", "rgb(43, 65, 98)");
        await radio(page, "实战").click();
        await startChat(page);
        await verifyState("chat", "rgb(30, 58, 49)");
      });

      test("M " + colorScheme + " 模式下挂起圆点颜色、尺寸、间距、切换槽宽度、留白对称与读屏名称", async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        await open(page);
        await startChat(page);
        await radio(page, "答疑").click();

        const paused = radio(page, "实战，有进行中的韩语对话");
        await expect(paused).toBeVisible();
        await expect(paused).toHaveAttribute("aria-label", "实战，有进行中的韩语对话");

        const dot = paused.locator(".chat-dot");
        await expect(dot).toBeVisible();
        await expect(dot).toHaveAttribute("aria-hidden", "true");
        await expect(dot).toHaveCSS(
          "background-color",
          colorScheme === "light" ? "rgb(16, 185, 129)" : "rgb(110, 231, 183)",
        );

        const dotRect = await rect(dot);
        near(dotRect.width, 6);
        near(dotRect.height, 6);

        const slotRect = await rect(page.locator(".mode-switch"));
        expect(slotRect.width).toBeGreaterThanOrEqual(128);
        expect(slotRect.width).toBeLessThanOrEqual(136);

        const metrics = await paused.locator("span").evaluate(span => {
          const cell = span.getBoundingClientRect();
          const textNode = Array.from(span.childNodes).find(n => n.nodeType === Node.TEXT_NODE)!;
          const range = document.createRange();
          range.selectNodeContents(textNode);
          const textRect = range.getBoundingClientRect();
          const dotBox = span.querySelector(".chat-dot")!.getBoundingClientRect();
          return {
            gap: dotBox.left - textRect.right,
            leftSpace: textRect.left - cell.left,
            rightSpace: cell.right - dotBox.right,
          };
        });
        near(metrics.gap, 4);
        near(metrics.leftSpace - metrics.rightSpace, 0);
      });
    }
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
    for (const item of [
      modeBar(page), radio(page, "实战"), radio(page, "答疑"),
      input, page.locator(".input-shell"), btn(page, "发送"), btn(page, "退出对话"),
    ]) {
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

test.describe("M6 窄屏对话状态栏", () => {
  test.use({ ...mobile, viewport: { width: 340, height: 740 } });

  test("M6 视口宽小于 360 时隐藏韩语对话中文字，切换和退出对话不换行不溢出", async ({ page }) => {
    await open(page);
    await startChat(page);
    await expect(modeBar(page)).toHaveAttribute("data-mode", "chat");
    const label = page.locator(".chat-status > span");
    await expect(label).toBeHidden();
    const practiceRadio = radio(page, "实战");
    const askRadio = radio(page, "答疑");
    const exit = btn(page, "退出对话");
    for (const item of [practiceRadio, askRadio, exit]) {
      await expect(item).toBeVisible();
      const lines = await item.evaluate(el => {
        const node = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()!;
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getClientRects().length;
      });
      expect(lines).toBe(1);
    }
    const switchRect = await rect(page.locator(".mode-switch"));
    const exitRect = await rect(exit);
    expect(switchRect.left).toBeGreaterThanOrEqual(0);
    expect(switchRect.right).toBeLessThanOrEqual(exitRect.left);
    expect(exitRect.right).toBeLessThanOrEqual(340);
    const overflows = await page.evaluate(() => [
      document.documentElement, document.body,
      document.querySelector(".mode-bar")!, document.querySelector(".mode-bar-inner")!,
    ].map(el => el.scrollWidth - el.clientWidth));
    for (const overflow of overflows) expect(overflow).toBeLessThanOrEqual(0);

    await page.setViewportSize({ width: 360, height: 740 });
    await expect(label).toBeVisible();
  });
});

for (const [label, device] of [["390", mobile], ["1280", desktop]] as const) {
  test.describe("U5 标题按钮外观、扩展点按区与段距 " + label, () => {
    test.use(device);

    test("U5 标题按钮高 30、上下 3 像素可触发朗读、段距 28/22/8、正文行内按钮高度不变", async ({ page }) => {
      await open(page);
      await radio(page, "答疑").click();

      await ask(page, "먹고 있어요 和 먹어요 怎么区分", [
        "먹고 있어요 强调“此刻正在吃”，먹어요 是一般的“吃”。",
        "",
        "먹고 있어요",
        "意思：正在吃。",
        "什么时候用：强调此刻。",
        "먹어요",
        "意思：吃。",
        "什么时候用：说习惯。",
        "",
        "另外要注意区分语境。",
      ].join("\n"));

      const card = lastReply(page);
      const headings = card.locator(".reply-text.heading");
      await expect(headings).toHaveCount(2);

      const firstHeadingBtn = headings.nth(0).locator('button[data-kind="inline"]');
      const secondHeadingBtn = headings.nth(1).locator('button[data-kind="inline"]');
      const bodyInlineBtn = card.locator('.reply-text.mixed button[data-kind="inline"]').first();

      // 外观高度 30，扩展点击区高度 40
      const firstBox = await rect(firstHeadingBtn);
      const secondBox = await rect(secondHeadingBtn);
      near(firstBox.height, 30);
      near(secondBox.height, 30);

      const afterHeights = await headings.locator('button[data-kind="inline"]').evaluateAll(nodes =>
        nodes.map(el => parseFloat(getComputedStyle(el, "::after").height)),
      );
      for (const h of afterHeights) near(h, 40);

      // 按钮可见边框上方 3 像素和下方 3 像素点按都能触发朗读
      for (const [button, expectedText] of [
        [firstHeadingBtn, "먹고 있어요"],
        [secondHeadingBtn, "먹어요"],
      ] as const) {
        const box = await rect(button);
        const cx = box.left + box.width / 2;
        for (const [posLabel, y] of [
          ["上方 3 像素", box.top - 3],
          ["下方 3 像素", box.bottom + 3],
        ] as const) {
          const hitSelf = await button.evaluate((el, point) => {
            const target = document.elementFromPoint(point.x, point.y);
            return target === el || el.contains(target);
          }, { x: cx, y });
          expect(hitSelf, `${expectedText} ${posLabel}应命中标题按钮`).toBe(true);

          if (device.hasTouch) {
            await page.touchscreen.tap(cx, y);
          } else {
            await page.mouse.click(cx, y);
          }
          await speechEvent(page, "start");
          expect((await speechLog(page)).calls.at(-1)).toBe(expectedText);
          await expect(button).toHaveAttribute("aria-pressed", "true");
          await speechEvent(page, "end");
          await expect(button).toHaveAttribute("aria-pressed", "false");
        }
      }

      // 间距：标题前有空行 28、没有空行 8、普通空行段距 22
      const gaps = await card.evaluate(el => {
        const children = Array.from(el.children).map(child => ({
          className: child.className,
          text: child.textContent ?? "",
          rect: child.getBoundingClientRect(),
        }));
        const intro = children[0]!;
        const heading1 = children[2]!;
        const labelBeforeHeading2 = children[4]!;
        const heading2 = children[5]!;
        const labelBeforeTail = children[7]!;
        const tail = children[9]!;
        return {
          headingAfterBlank: heading1.rect.top - intro.rect.bottom,
          headingWithoutBlank: heading2.rect.top - labelBeforeHeading2.rect.bottom,
          normalAfterBlank: tail.rect.top - labelBeforeTail.rect.bottom,
        };
      });
      near(gaps.headingAfterBlank, 28);
      near(gaps.headingWithoutBlank, 8);
      near(gaps.normalAfterBlank, 22);

      // 正文行内小按钮高度不变（未套用标题的 min-height: 30px 与 ::after 扩展层）
      const bodyInlineBox = await rect(bodyInlineBtn);
      expect(bodyInlineBox.height).toBeLessThan(29);
      near(bodyInlineBox.height, 27.6);
      const bodyInlineMeta = await bodyInlineBtn.evaluate(el => ({
        minHeight: getComputedStyle(el).minHeight,
        afterContent: getComputedStyle(el, "::after").content,
      }));
      expect(bodyInlineMeta.minHeight).toBe("auto");
      expect(bodyInlineMeta.afterContent).toBe("none");
    });
  });
}

import { expect, test } from "@playwright/test";
import {
  answerSearch, ask, btn, bubbles, calls, fail, lastReply, messages, open, practice, push, reply,
  search, send, speechEvent, speechLog,
} from "./app";
import { citations, delta, detail, finish, searchEnd, start, textEnd, textStart } from "./stream";

test("C1 从正在想到搜索，再到输出文字", async ({ page }) => {
  await open(page);
  await send(page, "갓생 是什么意思");
  const progress = page.getByRole("status");
  await expect(progress).toHaveText("正在想…");
  await search(page);
  await expect(progress).toHaveText("正在网上查找…");
  await push(page, ...searchEnd);
  await expect(progress).toHaveText("正在网上查找…");
  await push(page, textStart(2), delta("指自律的生活", 2));
  await expect(lastReply(page)).toHaveText("指自律的生活");
  await expect(progress).toHaveCount(0);
  await push(page, ...textEnd(2), ...finish());
  await expect(progress).toHaveCount(0);
});

test("C2 分片送达时隐藏所有标签和中文，完成后可展开和收起", async ({ page }) => {
  await open(page);
  await send(page, "早安");
  const body = "좋은 아침이에요.";
  const gloss = "早上好。";
  const show = btn(page, "查看中文");
  await push(page, start, textStart(), delta(body + "\n"));
  await expect(lastReply(page)).toHaveText(body);
  for (const fragment of ["<", "z", "h>", gloss, "</zh>"]) {
    await push(page, delta(fragment));
    expect(await lastReply(page).textContent()).toBe(body);
    await expect(page.locator("body")).not.toContainText(/<|早上好。/);
    await expect(show).toHaveCount(0);
  }
  await push(page, ...textEnd(), ...finish());
  await expect(show).toBeVisible();
  await expect(lastReply(page)).not.toContainText(/<|早上好。/);
  await show.click();
  await expect(page.getByText(gloss, { exact: true })).toBeVisible();
  await expect(lastReply(page)).not.toContainText(/<\/?zh>/);
  await btn(page, "收起中文").click();
  await expect(page.getByText(gloss, { exact: true })).toBeHidden();
  await expect(show).toBeVisible();
});

test("C2/C6 无中文标签和来源时不显示折叠入口", async ({ page }) => {
  await open(page);
  await ask(page, "晚安", "잘 자요.");
  await expect(btn(page, "查看中文")).toHaveCount(0);
  await expect(page.getByText(/参考了.*个网页/)).toHaveCount(0);
});

test("C3/C4 整行和行内韩文的朗读属性、结束、停止和切换", async ({ page }) => {
  await open(page);
  const sentence = "계란 두 개 주세요.";
  const word = "계란";
  await ask(page, "给我两个鸡蛋", sentence + "\n这里的 계란 是鸡蛋。");
  const full = btn(page, "朗读：" + sentence);
  const part = btn(page, "朗读：" + word);
  for (const [button, kind, text] of [[full, "block", sentence], [part, "inline", word]] as const) {
    await expect(button).toHaveAttribute("lang", "ko");
    await expect(button).toHaveAttribute("data-kind", kind);
    await expect(button).toHaveAttribute("aria-label", "朗读：" + text);
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await button.click();
    await speechEvent(page, "start");
    expect((await speechLog(page)).calls.at(-1)).toBe(text);
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await speechEvent(page, "end");
    await expect(button).toHaveAttribute("aria-pressed", "false");
  }
  await full.click();
  await expect(full).toHaveAttribute("aria-pressed", "true");
  await full.click();
  await expect(full).toHaveAttribute("aria-pressed", "false");
  expect((await speechLog(page)).cancellations).toBe(1);
  await full.click();
  await part.click();
  await expect(full).toHaveAttribute("aria-pressed", "false");
  await expect(part).toHaveAttribute("aria-pressed", "true");
  expect(await speechLog(page)).toEqual({ calls: [sentence, word, sentence, sentence, word], cancellations: 2 });
});

test("C5 生成过程中无朗读按钮，完成后才出现", async ({ page }) => {
  await open(page);
  await send(page, "谢谢");
  const play = lastReply(page).getByRole("button", { name: /^朗读：/ });
  await push(page, start, textStart(), delta("고마워요."));
  await expect(lastReply(page)).toHaveText("고마워요.");
  await expect(play).toHaveCount(0);
  await push(page, delta("\n也可以说 감사합니다。"), ...textEnd());
  await expect(lastReply(page)).toContainText("감사합니다");
  await expect(play).toHaveCount(0);
  await push(page, ...finish());
  await expect(play).toHaveCount(2);
});

test("C6 网页来源默认收起，展开可见标题、域名和安全新窗口链接", async ({ page }) => {
  await open(page);
  await send(page, "갓생 的意思");
  await search(page);
  await answerSearch(page, "充实的生活。");
  const sources = btn(page, "参考了 2 个网页");
  await expect(sources).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("link")).toHaveCount(0);
  await sources.click();
  await expect(page.getByRole("link")).toHaveCount(2);
  for (const { title, url } of citations) {
    const link = page.getByRole("link").filter({ hasText: title! });
    await expect(link.getByText(title!, { exact: true })).toBeVisible();
    await expect(link.getByText(new URL(url).hostname, { exact: true })).toBeVisible();
    await expect(link).toHaveAttribute("href", url);
    await expect(link).toHaveAttribute("target", "_blank");
    expect((await link.getAttribute("rel"))?.split(/\s+/)).toEqual(expect.arrayContaining(["noopener", "noreferrer"]));
  }
});

test("C7 达到 max_tokens 时末尾显示回复没写完", async ({ page }) => {
  await open(page);
  await send(page, "早安");
  await reply(page, "좋은", "max_tokens");
  await expect(lastReply(page)).toHaveText(/좋은\s*回复没写完$/);
});

test("C8 拒答仅显示指定文案，不留按钮和请求历史", async ({ page }) => {
  await open(page);
  await send(page, "안녕하세요");
  await reply(page, "部分文字", "refusal");
  await expect(lastReply(page)).toHaveText("这句没能回答，换个说法再试试。");
  await expect(lastReply(page).getByRole("button")).toHaveCount(0);
  await ask(page, "再见", "안녕히 가세요.");
  expect(await messages(page)).toEqual([practice("再见")]);
});

const errors = [
  [401, "密钥没通过验证，可能是填错了或已失效。"],
  [403, "这把密钥没有使用权限，请换一个密钥。"],
  [429, "刚才发得太快了，请过十几秒再试。"],
  ["network", "网络连不上，没收到回复。请检查网络后重试。"],
  [500, "Claude 那边暂时出错了，请稍后再试。"],
  [400, "Claude 没接受这次请求。常见原因是账户余额不足；也可以点「新对话」重新开始再试。"],
] as const;
for (const [status, text] of errors) {
  test("C9 " + status + " 保留气泡，显示准确文案和可用操作", async ({ page }) => {
    await open(page);
    await fail(page, status);
    const question = "明天见";
    await send(page, question);
    const alert = page.getByRole("alert");
    await expect(alert.getByText(text, { exact: true })).toBeVisible();
    if (status === 400) await expect(alert.getByText(detail, { exact: true })).toBeVisible();
    await expect(bubbles(page)).toHaveText([question]);
    const before = await calls(page);
    expect(before[0]?.messages).toEqual([practice(question)]);
    await expect(alert.getByRole("button")).toHaveCount(1);
    await fail(page);
    if (status === 401 || status === 403) {
      await alert.getByRole("button", { name: "修改密钥" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await btn(page, "关闭").click();
      await ask(page, "晚安", "잘 자요.");
      expect(await messages(page)).toEqual([practice("晚安")]);
    } else {
      await alert.getByRole("button", { name: "再试一次" }).click();
      await expect(alert).toBeHidden();
      await expect(btn(page, "停止生成")).toBeVisible();
      await expect(bubbles(page)).toHaveText([question]);
      await reply(page, "내일 봐요.");
      expect(await calls(page)).toHaveLength(before.length + 1);
      expect(await messages(page)).toEqual(before[0]!.messages);
      await expect(bubbles(page)).toHaveText([question]);
      await expect(lastReply(page).locator(".korean")).toHaveText("내일 봐요.");
      await expect(alert).toBeHidden();
    }
  });
}

for (const unsupported of [true, false]) {
  test("C10 点击朗读后才提示" + (unsupported ? "不支持" : "失败") + "且能关闭", async ({ page }) => {
    await open(page, { unsupported });
    const alert = page.getByRole("alert");
    await expect(alert).toHaveCount(0);
    await ask(page, "你好", "안녕하세요.");
    await expect(alert).toHaveCount(0);
    await btn(page, "朗读：안녕하세요.").click();
    if (!unsupported) {
      await expect(alert).toHaveCount(0);
      await speechEvent(page, "error");
    }
    await expect(alert).toHaveText(unsupported
      ? "这个浏览器不支持朗读，请换用手机自带的浏览器打开。"
      : "没能读出来。请在系统设置里添加韩语语音，或换一台设备试试。");
    await btn(page, "关闭提示").click();
    await expect(alert).toBeHidden();
  });
}

test("C11 短回复贴底，长回复气泡到顶后不再下滚，上翻后保持位置", async ({ page }) => {
  await open(page);
  const main = page.getByRole("main");
  const gap = () => main.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop);
  const top = () => main.evaluate(el => el.scrollTop);
  const maxScroll = () => main.evaluate(el => el.scrollHeight - el.clientHeight);
  const bubbleTop = () => page.evaluate(() => {
    const area = document.querySelector("main")!;
    const bubble = Array.from(area.querySelectorAll(".bubble")).at(-1)!;
    return bubble.getBoundingClientRect().top - area.getBoundingClientRect().top;
  });
  const long = "我们可以一起练习这句韩语。\n".repeat(50);

  // 先积累超出视口高度的历史记录
  await ask(page, "怎么练习？", long);
  await main.evaluate(el => { el.scrollTop = 0; });
  await expect.poll(gap).toBeGreaterThan(100);

  // 短回复贴底
  await send(page, "你好");
  await expect(page.getByText("正在想…")).toBeVisible();
  await expect.poll(gap).toBeLessThanOrEqual(1);
  await push(page, start, textStart(), delta("안녕"), delta("하세요."), ...textEnd(), ...finish());
  await expect(btn(page, "发送")).toBeVisible();
  await expect.poll(top).toBeGreaterThan(0);
  await expect.poll(gap).toBeLessThanOrEqual(1);

  // 长回复：先滚回顶部，发送后滚到底，长回复气泡到顶后滚动位置不再变化
  await main.evaluate(el => { el.scrollTop = 0; });
  await expect.poll(gap).toBeGreaterThan(100);
  await send(page, "再说说");
  await expect(page.getByText("正在想…")).toBeVisible();
  await expect.poll(gap).toBeLessThanOrEqual(1);
  await push(page, start, textStart(), delta(long));
  await expect.poll(async () => Math.abs((await bubbleTop()) - 16)).toBeLessThanOrEqual(2);
  await expect.poll(gap).toBeGreaterThan(100);
  const anchored = await top();
  const prevMax = await maxScroll();
  await push(page, delta(long));
  await expect.poll(maxScroll).toBeGreaterThan(prevMax + 500);
  expect(Math.abs((await top()) - anchored)).toBeLessThanOrEqual(1);
  expect(Math.abs((await bubbleTop()) - 16)).toBeLessThanOrEqual(2);

  // 上翻后保持位置，后续推送和生成结束都不拉回
  await main.hover();
  await page.mouse.wheel(0, -400);
  await expect.poll(top).toBeLessThan(anchored - 100);
  const position = await top();
  const prevGap = await gap();
  await push(page, delta(long + "最后一段"));
  await expect(lastReply(page)).toContainText("最后一段");
  await expect.poll(gap).toBeGreaterThan(prevGap + 500);
  expect(await top()).toBe(position);
  await push(page, ...textEnd(), ...finish());
  await expect(btn(page, "发送")).toBeVisible();
  expect(await top()).toBe(position);
});

test("C3 独占一行的时间、全角标点随整句朗读，含汉字时只读韩文", async ({ page }) => {
  await open(page);
  const lines = ["오후 3:30에 만나요.", "안녕하세요！"] as const;
  await ask(page, "举例", [...lines, "打招呼用 안녕。"].join("\n"));
  await expect(lastReply(page).locator('button[data-kind="block"]')).toHaveText([lines[0]]);
  await expect(lastReply(page).locator('button[data-kind="example"]')).toHaveText([lines[1]]);
  for (const [text, kind] of [[lines[0], "block"], [lines[1], "example"]] as const) {
    const button = btn(page, "朗读：" + text);
    await expect(button).toHaveAttribute("data-kind", kind);
    await expect(button).toHaveAttribute("aria-label", "朗读：" + text);
    await button.click();
    await speechEvent(page, "end");
  }
  expect((await speechLog(page)).calls).toEqual([...lines]);
  await expect(btn(page, "朗读：안녕")).toHaveAttribute("data-kind", "inline");
});

test("C9 仅最新错误条可操作，发出成功消息后旧错误保留文字", async ({ page }) => {
  await open(page);
  await fail(page, 500);
  await send(page, "明天见");
  const alerts = page.getByRole("alert");
  const first = alerts.first();
  const message = "Claude 那边暂时出错了，请稍后再试。";
  await expect(first.getByText(message)).toBeVisible();
  await expect(first.getByRole("button", { name: "再试一次" })).toBeVisible();
  await fail(page);
  await ask(page, "晚安", "잘 자요.");
  await expect(lastReply(page).locator(".korean")).toHaveText("잘 자요.");
  await expect(first).toHaveText(message);
  await expect(first.locator("button")).toHaveCount(0);
  await fail(page, 401);
  await send(page, "早上好");
  await expect(alerts).toHaveCount(2);
  await expect(alerts.last().getByRole("button", { name: "修改密钥" })).toBeVisible();
  await expect(first.locator("button")).toHaveCount(0);
});

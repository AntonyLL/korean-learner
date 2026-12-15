import { expect, test } from "@playwright/test";
import {
  ask, askMsg, btn, bubbles, calls, chat, field, lastReply, messages, mobile, modeBar, open, opened,
  practice, push, radio, reply, send, startChat,
} from "./app";
import { delta, finish, start, textEnd, textStart } from "./stream";

test.beforeEach(async ({ page }) => { await open(page); });

test("B1 占位、空白禁发、四行内增高、超过四行内部滚动", async ({ page }) => {
  const input = field(page);
  const sendButton = btn(page, "发送");
  await expect(input).toHaveAttribute("placeholder", "输入中文或韩语");
  await expect(sendButton).toBeDisabled();
  await input.fill("　 \n  ");
  await expect(sendButton).toBeDisabled();
  const heights: number[] = [];
  for (let i = 1; i <= 6; i++) {
    await input.fill(Array(i).fill("你好").join("\n"));
    await expect(sendButton).toBeEnabled();
    heights.push(await input.evaluate(el => el.clientHeight));
  }
  for (let i = 1; i < 4; i++) expect(heights[i]).toBeGreaterThan(heights[i - 1]!);
  expect(heights.slice(4)).toEqual([heights[3], heights[3]]);
  expect(await input.evaluate(el => {
    el.scrollTop = el.scrollHeight;
    return el.scrollHeight > el.clientHeight && el.scrollTop > 0;
  })).toBe(true);
  await startChat(page);
  await expect(input).toHaveAttribute("placeholder", "用韩语回复");
});

test("B2 鼠标设备输入法选字不发送，Shift+回车换行，回车发送", async ({ page }) => {
  const input = field(page);
  expect(await page.evaluate(() => matchMedia("(pointer: fine)").matches)).toBe(true);
  await input.fill("早上好");
  await input.dispatchEvent("keydown", { key: "Enter", code: "Enter", isComposing: true });
  await input.dispatchEvent("keydown", { key: "Enter", code: "Enter", keyCode: 229 });
  await expect(input).toHaveValue("早上好");
  await input.press("Shift+Enter");
  await expect(input).toHaveValue("早上好\n");
  expect(await calls(page)).toHaveLength(0);
  await input.pressSequentially("!");
  await input.press("Enter");
  await reply(page, "좋은 아침이에요!");
  expect(await messages(page)).toEqual([practice("早上好\n!")]);
  await expect(input).toHaveValue("");
});

test.describe("手机", () => {
  test.use(mobile);
  test("B2 触屏回车只换行，点发送才提交并失焦", async ({ page }) => {
    const input = field(page);
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    await input.tap();
    await input.fill("你好");
    await input.press("Enter");
    await expect(input).toHaveValue("你好\n");
    await expect(input).toBeFocused();
    expect(await calls(page)).toHaveLength(0);
    await input.pressSequentially("!");
    await btn(page, "发送").tap();
    await expect(input).not.toBeFocused();
    await reply(page, "안녕하세요!");
    expect(await messages(page)).toEqual([practice("你好\n!")]);
    await expect(input).not.toBeFocused();
  });
});

for (const mode of ["实战", "对话", "答疑"] as const) {
  test("B3/M8 " + mode + "仅请求含模式，气泡保留原文且韩文不可点击", async ({ page }) => {
    if (mode === "对话") await startChat(page);
    if (mode === "答疑") await radio(page, "答疑").click();
    const text = "오늘  뭐\n먹어요?";
    await ask(page, text, "좋아요.");
    const user = mode === "实战" ? practice : mode === "对话" ? chat : askMsg;
    expect((await messages(page)).at(-1)).toEqual(user(text));
    const bubble = bubbles(page).last();
    expect(await bubble.textContent()).toBe(text);
    await expect(bubble.getByRole("button")).toHaveCount(0);
    await expect(page.getByText(/\[模式:/)).toHaveCount(0);
  });

  test("B3/M8 " + mode + "发送和显示前去掉首尾空白与换行", async ({ page }) => {
    if (mode === "对话") await startChat(page);
    if (mode === "答疑") await radio(page, "答疑").click();
    const text = "오늘  뭐\n먹어요?";
    await ask(page, "  \n" + text + "\n　 ", "좋아요.");
    const user = mode === "实战" ? practice : mode === "对话" ? chat : askMsg;
    expect.soft((await messages(page)).at(-1)?.content).toBe(user(text).content);
    expect.soft(await bubbles(page).last().textContent()).toBe(text);
  });
}

test("B4/B5 只有最新且完成的纯韩文提问可接着聊，生成中、中文、混合和对话模式均无入口", async ({ page }) => {
  const action = btn(page, "接着用韩语聊");
  await ask(page, "我饿了", "배고파요.");
  await expect(action).toHaveCount(0);
  await send(page, "배고파요");
  await push(page, start, textStart(), delta("说得对。"));
  await expect(lastReply(page)).toHaveText("说得对。");
  await expect(action).toHaveCount(0);
  await push(page, ...textEnd(), ...finish());
  await expect(lastReply(page).getByRole("button", { name: "接着用韩语聊" })).toBeVisible();
  await send(page, "배고파요 这句对吗");
  await expect(btn(page, "停止生成")).toBeVisible();
  await expect(action).toHaveCount(0);
  await reply(page, "说得对。");
  await expect(action).toHaveCount(0);
  await startChat(page);
  await ask(page, "네", "좋아요.");
  await expect(action).toHaveCount(0);
});

test("B6 接着聊自动请求开始对话，隐藏开场气泡", async ({ page }) => {
  await ask(page, "배고파요", "说得对。");
  await btn(page, "接着用韩语聊").click();
  await expect(page.getByText("韩语对话中")).toBeVisible();
  await expect.poll(async () => (await calls(page)).length).toBe(2);
  expect((await messages(page)).at(-1)).toEqual(chat(opened));
  await expect(bubbles(page)).toHaveText(["배고파요"]);
  await reply(page, "뭐 먹고 싶어요?");
  await expect(bubbles(page)).toHaveText(["배고파요"]);
  await expect(page.getByText(opened)).toHaveCount(0);
});

test("B7 退出对话后保留记录并恢复实战模式", async ({ page }) => {
  await startChat(page);
  const status = page.getByText("韩语对话中");
  const exit = btn(page, "退出对话");
  await expect(modeBar(page)).toHaveAttribute("data-mode", "chat");
  await expect(status).toBeVisible();
  await expect(exit).toBeVisible();
  expect((await status.boundingBox())!.y).toBeLessThan((await field(page).boundingBox())!.y);
  const record = await page.locator(".messages").innerText();
  await exit.click();
  await expect(modeBar(page)).toHaveAttribute("data-mode", "practice");
  await expect(status).toBeHidden();
  await expect(exit).toBeHidden();
  expect(await page.locator(".messages").innerText()).toBe(record);
  await expect(field(page)).toHaveAttribute("placeholder", "输入中文或韩语");
  await ask(page, "晚安", "잘 자요.");
  expect((await messages(page)).at(-1)).toEqual(practice("晚安"));
});

test("B8 新对话重置记录和模式，生成中会中止请求，空状态不可用", async ({ page }) => {
  const reset = btn(page, "新对话");
  await expect(reset).toBeDisabled();
  await startChat(page);
  await reset.click();
  await expect(modeBar(page)).toHaveAttribute("data-mode", "practice");
  await expect(page.getByText("韩语对话中")).toBeHidden();
  await expect(page.getByText("想说哪句，直接发给我")).toBeVisible();
  await expect(page.locator(".messages")).toHaveCount(0);
  await expect(reset).toBeDisabled();
  await send(page, "早安");
  await push(page, start, textStart(), delta("좋은"));
  expect(await messages(page)).toEqual([practice("早安")]);
  await reset.click();
  await expect.poll(async () => (await calls(page)).at(-1)?.aborted).toBe(true);
  await expect(reset).toBeDisabled();
  await expect(page.getByText("想说哪句，直接发给我")).toBeVisible();
  await ask(page, "谢谢", "고마워요.");
  expect(await messages(page)).toEqual([practice("谢谢")]);
});

test("B9 停止生成中止请求，保留部分文字并标注已停止，不进入后续历史", async ({ page }) => {
  await send(page, "想吃鸡蛋");
  await push(page, start, textStart(), delta("계란"));
  await expect(lastReply(page)).toHaveText("계란");
  await btn(page, "停止生成").click();
  await expect(lastReply(page)).toHaveText(/계란\s*已停止$/);
  await expect.poll(async () => (await calls(page))[0]?.aborted).toBe(true);
  await ask(page, "晚安", "잘 자요.");
  expect(await messages(page)).toEqual([practice("晚安")]);
});

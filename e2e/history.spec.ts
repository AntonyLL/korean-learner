import { expect, test } from "@playwright/test";
import {
  answerSearch, ask, btn, bubbles, chat, fail, historyName, lastReply, messages, open, opened,
  practice, push, read, reply, search, send, startChat,
} from "./app";
import { block, citations, delta, results, start, textStart, tool } from "./stream";

const assistant = (text: string) => ({ role: "assistant", content: [block(text)] });

test("D1 第二轮完整携带第一轮消息、工具调用、搜索结果和引用块", async ({ page }) => {
  await open(page);
  const first = "갓생 是什么意思";
  const answer = "指自律、高效的生活。";
  await send(page, first);
  await search(page);
  await answerSearch(page, answer);
  await ask(page, "怎么用？", "갓생 살다");
  expect(await messages(page)).toEqual([
    practice(first), { role: "assistant", content: [tool, results, block(answer, citations)] }, practice("怎么用？"),
  ]);
});

test("D2 停止、出错、拒答连续出现，历史只保留成功轮次", async ({ page }) => {
  await open(page);
  await ask(page, "你好", "안녕");
  const history = [practice("你好"), assistant("안녕")];
  await send(page, "早安");
  await push(page, start, textStart(), delta("좋은"));
  await btn(page, "停止生成").click();
  await expect(lastReply(page)).toContainText("已停止");
  await fail(page, 500);
  await send(page, "晚安");
  await expect(page.getByRole("alert")).toBeVisible();
  expect(await messages(page)).toEqual([...history, practice("晚安")]);
  await fail(page);
  await send(page, "明天见");
  await reply(page, "部分文字", "refusal");
  expect(await messages(page)).toEqual([...history, practice("明天见")]);
  await ask(page, "再见", "또 봐요.");
  expect(await messages(page)).toEqual([...history, practice("再见")]);
});

test("D3 刷新保留记录、对话状态和历史，生成到一半刷新丢弃未完成轮次", async ({ page }) => {
  await open(page);
  await startChat(page);
  const history = [practice("안녕"), assistant("안녕하세요."), chat(opened), assistant("잘 지내요?")];
  await page.reload();
  await expect(bubbles(page)).toHaveText(["안녕"]);
  await expect(page.locator(".reply")).toHaveText(["안녕하세요.", "잘 지내요?"]);
  await expect(page.getByText("韩语对话中")).toBeVisible();
  await expect(btn(page, "退出对话")).toBeVisible();
  await send(page, "좋아요");
  await push(page, start, textStart(), delta("다행이네요"));
  expect(await messages(page)).toEqual([...history, chat("좋아요")]);
  await expect(lastReply(page)).toHaveText("다행이네요");
  await page.reload();
  await expect(page.getByText("韩语对话中")).toBeVisible();
  await expect(bubbles(page)).toHaveText(["안녕"]);
  await expect(page.locator(".reply")).toHaveText(["안녕하세요.", "잘 지내요?"]);
  await ask(page, "네", "좋아요.");
  expect(await messages(page)).toEqual([...history, chat("네")]);
});

test("D4 修改兼容标识后刷新回到空状态", async ({ page }) => {
  await open(page);
  await startChat(page);
  const saved = JSON.parse((await read(page, historyName))!);
  expect(saved.history).toHaveLength(4);
  expect(saved.signature).toBeTruthy();
  await page.evaluate(({ name, data }) => localStorage.setItem(name, JSON.stringify(data)), {
    name: historyName, data: { ...saved, signature: "incompatible" },
  });
  await page.reload();
  await expect(page.getByText("想说哪句，直接发给我")).toBeVisible();
  await expect(page.getByText("韩语对话中")).toHaveCount(0);
  await expect(btn(page, "新对话")).toBeDisabled();
  await ask(page, "你好", "안녕하세요.");
  expect(await messages(page)).toEqual([practice("你好")]);
});

test("D5 localStorage.setItem 抛错仍可完成对话", async ({ page }) => {
  await open(page, { noStorage: true });
  await ask(page, "最近好吗", "잘 지내요?");
  await expect(bubbles(page)).toHaveText(["最近好吗"]);
  await expect(lastReply(page).locator(".korean")).toHaveText("잘 지내요?");
  expect(await read(page, historyName)).toBeNull();
  await ask(page, "更正式点呢", "잘 지내세요?");
  expect(await messages(page)).toEqual([practice("最近好吗"), assistant("잘 지내요?"), practice("更正式点呢")]);
});

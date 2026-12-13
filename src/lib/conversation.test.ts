import { afterEach, expect, it, vi } from "vitest";
import { loadConversation, saveConversation, type Conversation } from "./conversation";

const key = "korean-learner.conversation";
const blank = { mode: "qa", turns: [], history: [] };
const saved: Conversation = {
  mode: "chat",
  turns: [{
    question: { mode: "qa", text: "안녕", opening: false },
    reply: { status: "done", text: "你好", sources: [{ title: "词典", url: "https://example.org" }] },
  }],
  history: [
    { role: "user", content: "[模式:问答]\n안녕" },
    { role: "assistant", content: [{ type: "text", text: "你好" }] },
  ],
};
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

it("保存并载入模式、界面记录和历史", () => {
  saveConversation(saved);
  expect(loadConversation()).toEqual(saved);
});
it.each([{ signature: "older" }, { history: [] }, { turns: [] }])("丢弃不兼容或轮数不符的记录 %j", change => {
  saveConversation(saved);
  const original = JSON.parse(localStorage.getItem(key)!);
  localStorage.setItem(key, JSON.stringify({ ...original, ...change }));
  expect(loadConversation()).toEqual(blank);
});
it("损坏的 JSON 返回空白", () => {
  localStorage.setItem(key, "{");
  expect(loadConversation()).toEqual(blank);
});
it("存储拒绝读写时仍可使用", () => {
  saveConversation(saved);
  const deny = () => { throw new DOMException("denied", "SecurityError"); };
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(deny);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(deny);
  expect(loadConversation()).toEqual(blank);
  expect(() => saveConversation(saved)).not.toThrow();
});

import { afterEach, expect, it, vi } from "vitest";
import { loadConversation, saveConversation, type Conversation } from "./conversation";
import { CHAT_START_TEXT, EXPLAIN_PREFIX, buildUserContent } from "./prompt";

const key = "korean-learner.conversation";
const blank: Conversation = { asking: false, chatting: false, turns: [], history: [] };
const saved: Conversation = {
  asking: true,
  chatting: true,
  turns: [
    {
      question: { mode: "practice", text: "你好", hidden: false },
      reply: { status: "done", text: "안녕하세요.", sources: [{ title: "词典", url: "https://example.org" }] },
    },
    {
      question: { mode: "ask", text: EXPLAIN_PREFIX + "안녕하세요.", hidden: true },
      reply: { status: "done", text: "这是常见问候语。", sources: [] },
    },
    {
      question: { mode: "chat", text: CHAT_START_TEXT, hidden: true },
      reply: { status: "done", text: "잘 지내요?", sources: [] },
    },
  ],
  history: [
    { role: "user", content: buildUserContent("practice", "你好") },
    { role: "assistant", content: [{ type: "text", text: "안녕하세요." }] },
    { role: "user", content: buildUserContent("ask", EXPLAIN_PREFIX + "안녕하세요.") },
    { role: "assistant", content: [{ type: "text", text: "这是常见问候语。" }] },
    { role: "user", content: buildUserContent("chat", CHAT_START_TEXT) },
    { role: "assistant", content: [{ type: "text", text: "잘 지내요?" }] },
  ],
};

function currentSignature(): string {
  saveConversation(blank);
  const raw = JSON.parse(localStorage.getItem(key)!) as { signature: string };
  localStorage.clear();
  return raw.signature;
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

it("X6 保存并载入新结构（含两种合法隐藏轮次）内容一致", () => {
  saveConversation(saved);
  expect(loadConversation()).toEqual(saved);
});

it.each([
  { mode: "practice", text: CHAT_START_TEXT },
  { mode: "practice", text: EXPLAIN_PREFIX + "안녕" },
  { mode: "practice", text: "你好" },
  { mode: "chat", text: "안녕" },
  { mode: "chat", text: CHAT_START_TEXT + "多余" },
  { mode: "chat", text: EXPLAIN_PREFIX + "안녕" },
  { mode: "ask", text: CHAT_START_TEXT },
  { mode: "ask", text: "你好" },
] as const)("X6 拒绝非法隐藏轮次 %j", ({ mode, text }) => {
  const signature = currentSignature();
  localStorage.setItem(key, JSON.stringify({
    signature,
    asking: false,
    chatting: false,
    turns: [{
      question: { mode, text, hidden: true },
      reply: { status: "done", text: "回复", sources: [] },
    }],
    history: [
      { role: "user", content: buildUserContent(mode, text) },
      { role: "assistant", content: [{ type: "text", text: "回复" }] },
    ],
  }));
  expect(loadConversation()).toEqual(blank);
});

it.each([
  ["仅含前缀", EXPLAIN_PREFIX],
  ["前缀后全是半角空格", EXPLAIN_PREFIX + "   "],
  ["前缀后全是混合空白", EXPLAIN_PREFIX + " \t\n\u3000 "],
] as const)("N2 隐藏讲解消息%s时按不合法处理并返回空对话", (_label, text) => {
  const signature = currentSignature();
  localStorage.setItem(key, JSON.stringify({
    signature,
    asking: false,
    chatting: false,
    turns: [{
      question: { mode: "ask", text, hidden: true },
      reply: { status: "done", text: "这是讲解。", sources: [] },
    }],
    history: [
      { role: "user", content: buildUserContent("ask", text) },
      { role: "assistant", content: [{ type: "text", text: "这是讲解。" }] },
    ],
  }));
  expect(loadConversation()).toEqual(blank);
});

it.each([
  ["前缀后直接跟正文", EXPLAIN_PREFIX + "이 앱 너무 재밌어요."],
  ["前缀后带空白与正文", EXPLAIN_PREFIX + "  안녕하세요.  "],
] as const)("N2 隐藏讲解消息%s时正常恢复", (_label, text) => {
  const expected: Conversation = {
    asking: false,
    chatting: false,
    turns: [{
      question: { mode: "ask", text, hidden: true },
      reply: { status: "done", text: "这是讲解。", sources: [] },
    }],
    history: [
      { role: "user", content: buildUserContent("ask", text) },
      { role: "assistant", content: [{ type: "text", text: "这是讲解。" }] },
    ],
  };
  saveConversation(expected);
  expect(loadConversation()).toEqual(expected);
});

it.each([
  ["旧顶层 mode 字段（qa）", (signature: string) => ({
    signature, mode: "qa", turns: [], history: [],
  })],
  ["旧顶层 mode 字段（chat）", (signature: string) => ({
    signature, mode: "chat", turns: [], history: [],
  })],
  ["旧轮次 opening 字段", (signature: string) => ({
    signature,
    asking: false,
    chatting: false,
    turns: [{
      question: { mode: "practice", text: "안녕", opening: false },
      reply: { status: "done", text: "你好", sources: [] },
    }],
    history: [
      { role: "user", content: "[模式:实战]\n안녕" },
      { role: "assistant", content: [{ type: "text", text: "你好" }] },
    ],
  })],
  ["旧轮次 mode 为 qa", (signature: string) => ({
    signature,
    asking: false,
    chatting: false,
    turns: [{
      question: { mode: "qa", text: "안녕", hidden: false },
      reply: { status: "done", text: "你好", sources: [] },
    }],
    history: [
      { role: "user", content: "[模式:实战]\n안녕" },
      { role: "assistant", content: [{ type: "text", text: "你好" }] },
    ],
  })],
  ["历史里出现旧标记 [模式:问答]", (signature: string) => ({
    signature,
    asking: false,
    chatting: false,
    turns: [{
      question: { mode: "practice", text: "안녕", hidden: false },
      reply: { status: "done", text: "你好", sources: [] },
    }],
    history: [
      { role: "user", content: "[模式:问答]\n안녕" },
      { role: "assistant", content: [{ type: "text", text: "你好" }] },
    ],
  })],
] as const)("X6 拒绝旧结构或旧标记：%s", (_label, build) => {
  const signature = currentSignature();
  localStorage.setItem(key, JSON.stringify(build(signature)));
  expect(loadConversation()).toEqual(blank);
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

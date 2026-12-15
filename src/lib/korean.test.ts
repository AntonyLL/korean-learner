import { expect, it } from "vitest";
import { hasHanzi, hasKorean, isKoreanOnly, splitKorean } from "./korean";

const whole = [
  "배가 고파서 삶은 계란 두 개 먹고 싶어요.", "계란 2개 주세요", "3시 30분에 만나요",
  "PC방에 가요", "A형이에요", "OK 좋아요", "ㅋㅋㅋ 진짜요?", "네, 좋아요",
];
const examples: [string, string[]][] = [
  ...whole.map((line): [string, string[]] => [line, [line]]),
  ["「두 개」是固有数词“两个”的意思", ["두 개"]],
  ["먹다 (meokda) 是“吃”", ["먹다"]],
  ["이/가 和 은/는 的区别", ["이", "가", "은", "는"]],
  ["改成：배고파요! 더 자연스러워요.", ["배고파요! 더 자연스러워요."]],
  ["계란，달걀 都可以", ["계란", "달걀"]],
  ["CPU 是 중앙처리장치", ["중앙처리장치"]],
  ["'안녕'的意思", ["안녕"]],
  ["**삶은 계란**", ["삶은 계란"]],
  ["먹고 싶어요 - 想吃", ["먹고 싶어요"]],
  ["第 2 个词", []], ["没有韩文", []], ["", []],
];

it.each(examples)("splitKorean(%j) 保留原文并提取韩文", (line, expected) => {
  const parts = splitKorean(line);
  expect(parts.map(p => p.text).join("")).toBe(line);
  expect(parts.every(p => p.text.length > 0)).toBe(true);
  expect(parts.some((p, i) => p.kind === "text" && parts[i - 1]?.kind === "text")).toBe(false);
  expect(parts.filter(p => p.kind === "korean").map(p => p.text)).toEqual(expected);
  if (!line) expect(parts).toEqual([]);
  else if (!expected.length) expect(parts).toEqual([{ kind: "text", text: line }]);
});

it.each([
  ["배고파요.", true], ["배고파요 这句对吗", false], ["我饿了", false],
  ["OK 좋아요 2개", true], ["", false],
] as const)("isKoreanOnly(%j) → %s", (text, result) => {
  expect(isKoreanOnly(text)).toBe(result);
});

it.each([
  ["오후 3:30에 만나요.", true], ["笑声 ㅋㅋㅋ", true], ["下午 3:30 OK!", false], ["", false],
] as const)("hasKorean(%j) → %s", (text, result) => {
  expect(hasKorean(text)).toBe(result);
});

it.each([
  ["你好", true], ["배고파요 这句对吗", true], ["배고파요.", false], ["OK 123", false], ["", false],
] as const)("hasHanzi(%j) → %s", (text, result) => {
  expect(hasHanzi(text)).toBe(result);
});

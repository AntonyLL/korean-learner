import { expect, it } from "vitest";
import { buildUserContent, SYSTEM_PROMPT } from "./prompt";

it.each([
  ["practice", "[模式:实战]"],
  ["chat", "[模式:对话]"],
  ["ask", "[模式:答疑]"],
] as const)("构造 %s 用户消息", (mode, marker) => {
  expect(buildUserContent(mode, "你好")).toBe(marker + "\n你好");
});

it.each([
  "[模式:实战]", "[模式:对话]", "[模式:答疑]", "（开始对话）", "讲一下这句的用法：", "<zh>",
])("系统提示词包含 %s", marker => {
  expect(SYSTEM_PROMPT).toContain(marker);
});

it("系统提示词不再包含旧标记 [模式:问答]", () => {
  expect(SYSTEM_PROMPT).not.toContain("[模式:问答]");
});

it("系统提示词包含答疑比较格式与追问引出例句规则", () => {
  expect(SYSTEM_PROMPT).toContain(
    "比较两个词时，每块第一行写这个词，后面跟一个中文括号，括号里是汉字来源或最简短的意思（两个词都要带括号）；比较两种语法、两种说法或两句话时，每块第一行就是它本身。",
  );
  expect(SYSTEM_PROMPT).toContain(
    "要给例句或别的说法时，先用半句中文引出，再另起一行写韩文。",
  );
});

it("N3 系统提示词答疑规则包含四处更新原句且不含旧表述", () => {
  expect(SYSTEM_PROMPT).toContain(
    "这条消息不管是中文还是韩语、是不是问句，都不要只回一句翻译，也不要当成闲聊去接他的话。他问的是韩语问题，就回答这个问题，问话本身（比如“这个怎么说”“是一个意思吗”）不要翻译成韩语；他只发来一句话、没说要问什么，就把这句话讲清楚（见下面对应的两条）。",
  );
  expect(SYSTEM_PROMPT).toContain(
    "只有回答“某句中文用韩语怎么说”时，回复的第一行才是独占一行的韩文；其他情况（包括他让你造句、举例子）第一行先用中文说一句，韩文例句放在后面。",
  );
  expect(SYSTEM_PROMPT).toContain(
    "两个词、两种说法或两句话是不是一个意思、有什么区别：第一行用一句话下结论。",
  );
  expect(SYSTEM_PROMPT).toContain(
    "下面几行用相同的小标签依次说明：比较两个词用“核心意思：”“常见搭配：”；比较两种语法或两种说法用“意思：”“什么时候用：”；比较两句话哪句对、哪句更自然用“意思：”“自然程度：”。",
  );
  expect(SYSTEM_PROMPT).toContain(
    "最后给例句：比较两个词、两种语法或说法时每个一句；比较两句话哪句更自然时，有更自然的说法才补一句。",
  );
  expect(SYSTEM_PROMPT).toContain(
    "某句中文用韩语怎么说；或者他只发来一句日常的中文、没说要问什么（陈述句、问句都算，比如“这个软件好好玩”“你今天中午吃什么？”），那是他想学这句话的韩语：第一行直接写最常用的那句韩语（默认해요体，他说明了对象或场合就按他说的）。",
  );
  expect(SYSTEM_PROMPT).not.toContain("都是在问你，要回答它");
});

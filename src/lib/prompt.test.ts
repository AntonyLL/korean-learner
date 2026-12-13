import { expect, it } from "vitest";
import { buildUserContent, SYSTEM_PROMPT } from "./prompt";

it.each([["qa", "[模式:问答]"], ["chat", "[模式:对话]"]] as const)(
  "构造 %s 用户消息", (mode, marker) => {
    expect(buildUserContent(mode, "你好")).toBe(marker + "\n你好");
  },
);
it.each(["[模式:问答]", "[模式:对话]", "（开始对话）", "<zh>"])("系统提示词包含 %s", marker => {
  expect(SYSTEM_PROMPT).toContain(marker);
});

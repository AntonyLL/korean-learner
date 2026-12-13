import { expect, it } from "vitest";
import { parseReply, streamingBody } from "./reply";

it.each([
  ["  A \n B  ", "A \n B", null],
  ["A\n<zh>甲</zh>", "A", "甲"],
  ["\n A\n\n \n<zh>\n甲 \n</zh>\n\n", "A", "甲"],
] as const)("parseReply(%j) 分离正文和中文", (text, body, gloss) => {
  expect(parseReply(text)).toEqual({ body, gloss });
});

it("parseReply 最终文本中未闭合的 <zh> 仍保留中文", () => {
  expect(parseReply("A\n<zh>甲")).toEqual({ body: "A", gloss: "甲" });
});

it.each(["<", "<z", "<zh", "<zh>甲", "<zh>甲</zh>"])("streamingBody 隐藏 %s", tail => {
  expect(streamingBody("A\n" + tail)).toBe("A");
});

it("streamingBody 保留正文中的小于号", () => {
  expect(streamingBody("1 < 2 的意思")).toBe("1 < 2 的意思");
});

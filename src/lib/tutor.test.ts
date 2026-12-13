import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { BetaContainer, BetaContentBlock } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { TutorError, contentForHistory, runTurn, type ApiMessage } from "./tutor";
import {
  block, citations, delta, detail, encode, errorBody, finish, key, results,
  searchEnd, searchStart, start, textEnd, textStart, tool, type Event, type Stop,
} from "../../e2e/stream";

const fetchMock = vi.fn<typeof fetch>();
const system = "测试系统提示";
const initial = (): ApiMessage[] => [{ role: "user", content: "[模式:问答]\n你好" }];
const events = { onText: vi.fn(), onSearching: vi.fn() };
function request(index: number) {
  const [url, init] = fetchMock.mock.calls[index]!;
  return { url: String(url), method: init!.method, headers: new Headers(init!.headers), body: JSON.parse(String(init!.body)) };
}
function turn(messages = initial(), signal?: AbortSignal) {
  return runTurn({ apiKey: key, messages, system, events, signal });
}
function respond(content: Event[], stop?: Stop, container: BetaContainer | null = null) {
  const end = finish(stop);
  for (const event of end) {
    if (event.type === "message_delta") event.delta.container = container;
  }
  fetchMock.mockResolvedValueOnce(new Response(encode([start, ...content, ...end]), {
    headers: { "Content-Type": "text/event-stream" },
  }));
}
function textEvents(...parts: string[]) {
  return [textStart(), ...parts.map(part => delta(part)), ...textEnd()];
}

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("POST 请求发往 api.anthropic.com 的 /v1/messages", async () => {
  respond(textEvents("안녕"));
  await turn();
  expect(request(0).method).toBe("POST");
  const url = new URL(request(0).url);
  expect(url.host).toBe("api.anthropic.com");
  expect(url.pathname).toBe("/v1/messages");
});

it("请求模型、工具、参数和测试版标头", async () => {
  respond(textEvents("안녕"));
  await turn();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const { headers, body } = request(0);
  expect(body).toMatchObject({
    model: "claude-opus-5-5", fallbacks: "default", output_config: { effort: "low" },
    stream: true, system, messages: initial(),
  });
  expect(body.tools).toEqual([{ type: "web_search_20260209", name: "web_search", max_uses: 3 }]);
  for (const name of ["thinking", "temperature", "top_p", "top_k", "tool_choice"]) {
    expect(body).not.toHaveProperty(name);
  }
  expect(headers.get("anthropic-beta")).toContain("server-side-fallback-2026-07-01");
});

it("Authorization 标头以 Bearer 传入密钥", async () => {
  respond(textEvents("안녕"));
  await turn();
  const { headers } = request(0);
  expect(headers.get("Authorization")).toBe("Bearer sk-ant-test-0000");
});

it("普通回复按增量回调，完整保留每个内容块", async () => {
  respond([...textEvents("안녕", "하세요"), textStart(1), delta("!", 1), ...textEnd(1)]);
  const result = await turn();
  expect(events.onText.mock.calls).toEqual([["안녕"], ["하세요"], ["!"]]);
  expect(events.onSearching).not.toHaveBeenCalled();
  expect(result).toEqual({
    assistant: [{ role: "assistant", content: [block("안녕하세요"), block("!")] }],
    text: "안녕하세요!", stop: "done", sources: [],
  });
});

it("搜索提示先于文字结束，来源只按引用顺序去重，缺标题时显示网址", async () => {
  const first = { ...citations[1]!, title: null };
  const second = citations[0]!;
  const refs = [first, second, { ...first, title: "重复" }];
  respond([searchStart, ...searchEnd, textStart(2), delta("갓생", 2), ...textEnd(2, refs)]);
  const result = await turn();
  expect(events.onSearching.mock.calls).toEqual([[true], [false]]);
  const [begin, end] = events.onSearching.mock.invocationCallOrder;
  expect(begin).toBeLessThan(end!);
  expect(end).toBeLessThan(events.onText.mock.invocationCallOrder[0]!);
  expect(result.sources).toEqual([{ url: first.url, title: first.url }, { url: second.url, title: second.title }]);
  expect(result.assistant).toEqual([{ role: "assistant", content: [tool, results, block("갓생", refs)] }]);
});

it("pause_turn 仅续接第一条完整 assistant，保留两条结果，不改入参", async () => {
  const messages = initial();
  respond([searchStart, ...searchEnd, textStart(2), delta("甲", 2), ...textEnd(2)], "pause_turn");
  respond(textEvents("乙"));
  const result = await turn(messages);
  const first = { role: "assistant", content: [tool, results, block("甲")] };
  expect(messages).toEqual(initial());
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(request(0).body.messages).toEqual(initial());
  expect(request(1).body.messages).toEqual([...initial(), first]);
  expect(result.assistant).toEqual([first, { role: "assistant", content: [block("乙")] }]);
  expect(result.text).toBe("甲乙");
  expect(result.stop).toBe("done");
});

const containerA: BetaContainer = { id: "c_A", expires_at: "2030-01-01T00:00:00Z", skills: null };
const containerB: BetaContainer = { ...containerA, id: "c_B" };

it("连续 pause_turn 使用最近响应的容器标识，下一轮首个请求不继承", async () => {
  respond(textEvents("甲"), "pause_turn", containerA);
  respond(textEvents("乙"), "pause_turn", containerB);
  respond(textEvents("丙"), "end_turn", containerB);
  const result = await turn();
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(request(0).body).not.toHaveProperty("container");
  expect(request(1).body.container).toBe("c_A");
  expect(request(2).body.container).toBe("c_B");

  respond(textEvents("丁"));
  await turn([...initial(), ...result.assistant, { role: "user", content: "[模式:问答]\n再见" }]);
  expect(fetchMock).toHaveBeenCalledTimes(4);
  expect(request(3).body).not.toHaveProperty("container");
});

it("pause_turn 没有容器时续答请求不含 container 字段", async () => {
  respond(textEvents("甲"), "pause_turn");
  respond(textEvents("乙"));
  await turn();
  expect(request(0).body).not.toHaveProperty("container");
  expect(request(1).body).not.toHaveProperty("container");
});

it("连续 pause_turn 中第二次响应没有容器时，第三次请求不带旧标识", async () => {
  respond(textEvents("甲"), "pause_turn", containerA);
  respond(textEvents("乙"), "pause_turn");
  respond(textEvents("丙"));
  await turn();
  expect(request(1).body.container).toBe("c_A");
  expect(request(2).body).not.toHaveProperty("container");
});

it.each(["refusal", "max_tokens"] as const)("处理 %s 的历史", async stop => {
  respond(textEvents("部分"), stop);
  const result = await turn();
  expect(result.stop).toBe(stop);
  expect(result.assistant).toEqual(stop === "refusal" ? [] : [{ role: "assistant", content: [block("部分")] }]);
});

async function checkError(promise: ReturnType<typeof turn>, kind: string) {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(TutorError);
  expect(error).toMatchObject({ kind });
  if (kind === "bad_request") expect(error).toHaveProperty("message", expect.stringContaining(detail));
}
it.each([
  [401, "auth"], [403, "forbidden"], [429, "rate_limit"], [500, "server"], [529, "server"], [400, "bad_request"],
] as const)("HTTP %i → %s", async (status, kind) => {
  fetchMock.mockResolvedValueOnce(new Response(errorBody(status), {
    status, headers: { "Content-Type": "application/json", "x-should-retry": "false" },
  }));
  await checkError(turn(), kind);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
it("网络中断 → network", async () => {
  vi.useFakeTimers();
  fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
  const checked = checkError(turn(), "network");
  await vi.advanceTimersByTimeAsync(5000);
  await checked;
  expect(fetchMock).toHaveBeenCalled();
});
it("请求中止 → aborted", async () => {
  const controller = new AbortController();
  fetchMock.mockImplementation(async () => {
    controller.abort();
    throw new DOMException("Aborted", "AbortError");
  });
  await checkError(turn(initial(), controller.signal), "aborted");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

const thinking = { type: "thinking", thinking: "过程", signature: "signature" } as const;
const redacted = { type: "redacted_thinking", data: "opaque" } as const;
const clientTool = { type: "tool_use", id: "toolu_test", name: "test", input: {} } as const;
const fallback = {
  type: "fallback", from: { model: "model-a" }, to: { model: "model-b" },
  trigger: { type: "refusal", category: null },
} as const;

it("contentForHistory 无切换时返回同一数组", () => {
  const content = [thinking, redacted, clientTool, tool, block("正常")];
  expect(contentForHistory(content)).toBe(content);
});

it("contentForHistory 只在开头切换时保留原样", () => {
  const content = [fallback, thinking, redacted, clientTool, results, block("正常")];
  const original = structuredClone(content);
  expect(contentForHistory(content)).toEqual(original);
});

it("contentForHistory 中途切换前只保留原序的文字和配对的服务端工具，之后全部保留", () => {
  const first = block("甲", citations);
  const second = block("乙");
  const after = [
    { ...thinking, signature: "new" }, { ...redacted, data: "new" }, { ...clientTool, id: "new" },
    { ...tool, id: "new-call" }, { ...results, tool_use_id: "new-result" }, block("丙"),
  ];
  const content = [
    thinking, first, redacted, clientTool, { ...tool, id: "missing-result" },
    tool, results, { ...results, tool_use_id: "missing-call" }, second, fallback, ...after,
  ];
  const original = structuredClone(content);
  const refs = content.slice();
  expect(contentForHistory(content)).toEqual([first, tool, results, second, fallback, ...after]);
  expect(content).toStrictEqual(original);
  refs.forEach((item, i) => expect(content[i]).toBe(item));
});

it("contentForHistory 两次切换以最后一个为界，保留两个切换块", () => {
  const last = { ...fallback, from: fallback.to, to: { model: "model-c" } };
  const content = [thinking, fallback, redacted, block("中间"), clientTool, last, thinking, block("结束")];
  expect(contentForHistory(content)).toEqual([fallback, block("中间"), last, thinking, block("结束")]);
});

function fallbackReply(stop: Stop) {
  const content: BetaContentBlock[] = [block("甲"), redacted, fallback, thinking, block("乙")];
  const stream = content.flatMap((content_block, index): Event[] => [
    { type: "content_block_start", index, content_block },
    { type: "content_block_stop", index },
  ]);
  respond(stream, stop);
  return { role: "assistant", content: contentForHistory(content) };
}

it("runTurn 只把中途切换后允许回传的内容写入 assistant", async () => {
  const expected = fallbackReply("end_turn");
  expect((await turn()).assistant).toEqual([expected]);
});

it("runTurn 续答请求和返回历史都使用过滤后的 assistant", async () => {
  const first = fallbackReply("pause_turn");
  respond(textEvents("丙"));
  const result = await turn();
  expect(request(1).body.messages).toEqual([...initial(), first]);
  expect(result.assistant).toEqual([first, { role: "assistant", content: [block("丙")] }]);
});

it("runTurn 第五次续答仍要求 pause_turn 时停止并抛出 unknown", async () => {
  for (let i = 0; i < 6; i++) respond(textEvents(String(i)), "pause_turn");
  await checkError(turn(), "unknown");
  expect(fetchMock).toHaveBeenCalledTimes(6);
});

it("runTurn 第五次续答正常结束时返回全部六次回复", async () => {
  for (let i = 0; i < 5; i++) respond(textEvents(String(i)), "pause_turn");
  respond(textEvents("5"));
  const result = await turn();
  expect(fetchMock).toHaveBeenCalledTimes(6);
  expect(result.stop).toBe("done");
  expect(result.assistant).toHaveLength(6);
  expect(result.text).toBe("012345");
});

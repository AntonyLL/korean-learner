import type {
  BetaRawMessageStreamEvent, BetaStopReason, BetaTextBlock, BetaCitationsWebSearchResultLocation,
  BetaServerToolUseBlock, BetaWebSearchToolResultBlock, BetaUsage,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";

export const key = "sk-ant-test-0000";
export const detail = "Your credit balance is too low to access the Anthropic API.";
export type Stop = BetaStopReason;
export type Event = BetaRawMessageStreamEvent;
export type Citation = BetaCitationsWebSearchResultLocation;
const usage: BetaUsage = {
  input_tokens: 20, output_tokens: 1, cache_creation: null, cache_creation_input_tokens: null,
  cache_read_input_tokens: null, fallback_credit: null, inference_geo: null, iterations: null,
  output_tokens_details: null, server_tool_use: null, service_tier: null, speed: null,
};
export const start: Event = {
  type: "message_start",
  message: {
    id: "msg_test", type: "message", role: "assistant", model: "claude-opus-5-5", content: [],
    stop_reason: null, stop_sequence: null, stop_details: null, container: null,
    context_management: null, diagnostics: null, usage,
  },
};
export const citations: Citation[] = [
  { title: "갓생 - 나무위키", url: "https://namu.wiki/w/갓생" },
  { title: "신조어 '갓생' 뜻과 유래", url: "https://www.korean.go.kr/front/onlineQna/view.do" },
].map((source, i) => ({
  ...source, type: "web_search_result_location", cited_text: "갓생", encrypted_index: "index" + i,
}));
export const tool: BetaServerToolUseBlock = {
  type: "server_tool_use", id: "srvtoolu_test", name: "web_search", input: { query: "갓생 뜻" },
};
export const results: BetaWebSearchToolResultBlock = {
  type: "web_search_tool_result", tool_use_id: tool.id,
  content: citations.map(({ title, url }, i) => ({
    type: "web_search_result", url, title: title!, page_age: null, encrypted_content: "encrypted" + i,
  })),
};
export const searchStart: Event = {
  type: "content_block_start", index: 0, content_block: { ...tool, input: {} },
};
export const searchEnd: Event[] = [
  { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify(tool.input) } },
  { type: "content_block_stop", index: 0 },
  { type: "content_block_start", index: 1, content_block: results },
  { type: "content_block_stop", index: 1 },
];

export function block(text: string, refs: Citation[] | null = null): BetaTextBlock {
  return { type: "text", text, citations: refs };
}
export function textStart(index = 0): Event {
  return { type: "content_block_start", index, content_block: block("") };
}
export function delta(text: string, index = 0): Event {
  return { type: "content_block_delta", index, delta: { type: "text_delta", text } };
}
export function textEnd(index = 0, refs: Citation[] = []): Event[] {
  return [
    ...refs.map((citation): Event => ({
      type: "content_block_delta", index, delta: { type: "citations_delta", citation },
    })),
    { type: "content_block_stop", index },
  ];
}
export function finish(stop: Stop = "end_turn"): Event[] {
  return [{
    type: "message_delta", usage: { ...usage, output_tokens: 20 }, context_management: null,
    delta: { stop_reason: stop, stop_sequence: null, stop_details: null, container: null },
  }, { type: "message_stop" }];
}
export function encode(events: Event[]) {
  return events.map(event => "event: " + event.type + "\ndata: " + JSON.stringify(event) + "\n\n").join("");
}
export function errorBody(status: number) {
  return JSON.stringify({ type: "error", error: { type: "api_error", message: status === 400 ? detail : "Test failure" } });
}

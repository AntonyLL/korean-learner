import Anthropic from "@anthropic-ai/sdk";
import { SYSTEM_PROMPT } from "./prompt";

const model = "claude-opus-5-5";
const tools: Anthropic.Beta.BetaWebSearchTool20260209[] = [
  { type: "web_search_20260209", name: "web_search", max_uses: 3 },
];
// Claude 要求历史消息之前的 system 和 tools 与当时完全一致，否则整个请求会被拒绝。
export const REQUEST_SIGNATURE = JSON.stringify({ model, tools, system: SYSTEM_PROMPT });

export type ApiMessage = Anthropic.Beta.BetaMessageParam;
export type Source = { url: string; title: string };
export type TurnEvents = {
  onText(delta: string): void;
  onSearching(active: boolean): void;
};
export type TurnResult = {
  assistant: ApiMessage[];
  text: string;
  sources: Source[];
  stop: "done" | "refusal" | "max_tokens";
};
export type TutorErrorKind =
  | "auth"
  | "forbidden"
  | "rate_limit"
  | "server"
  | "network"
  | "aborted"
  | "bad_request"
  | "unknown";

export class TutorError extends Error {
  readonly kind: TutorErrorKind;

  constructor(kind: TutorErrorKind, message: string) {
    super(message);
    this.name = "TutorError";
    this.kind = kind;
  }
}

function errorKind(error: unknown): TutorErrorKind {
  if (error instanceof Anthropic.AuthenticationError) return "auth";
  if (error instanceof Anthropic.PermissionDeniedError) return "forbidden";
  if (error instanceof Anthropic.RateLimitError) return "rate_limit";
  if (error instanceof Anthropic.APIUserAbortError) return "aborted";
  if (error instanceof Anthropic.APIConnectionError) return "network";
  if (error instanceof Anthropic.BadRequestError) return "bad_request";
  if (error instanceof Anthropic.APIError && error.status !== undefined && error.status >= 500) {
    return "server";
  }
  return "unknown";
}

const maxContinuations = 5;

/** messages 是包含本次用户消息的完整历史，调用方的数组不会被修改。 */
export async function runTurn(opts: {
  apiKey: string;
  system: string;
  messages: ApiMessage[];
  signal?: AbortSignal;
  events: TurnEvents;
}): Promise<TurnResult> {
  const { apiKey, system, signal, events } = opts;
  let messages = opts.messages;
  const assistant: ApiMessage[] = [];
  let text = "";
  const sources: Source[] = [];
  const seenUrls = new Set<string>();
  let searching = false;

  function finishSearch() {
    if (!searching) return;
    searching = false;
    events.onSearching(false);
  }

  try {
    const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
    for (let continuation = 0; ; continuation++) {
      const stream = client.beta.messages.stream(
        {
          model,
          max_tokens: 16000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          output_config: { effort: "low" },
          system,
          tools,
          messages,
        },
        { signal },
      );
      stream.on("streamEvent", (event) => {
        if (event.type === "content_block_start" && event.content_block.type === "server_tool_use") {
          searching = true;
          events.onSearching(true);
        }
      });
      stream.on("text", (delta) => {
        finishSearch();
        events.onText(delta);
      });

      const { content, stop_reason } = await stream.finalMessage();
      for (const block of content) {
        if (block.type !== "text") continue;
        text += block.text;
        for (const citation of block.citations ?? []) {
          if (citation.type !== "web_search_result_location" || seenUrls.has(citation.url)) continue;
          seenUrls.add(citation.url);
          sources.push({ url: citation.url, title: citation.title ?? citation.url });
        }
      }

      if (stop_reason === "refusal") return { assistant: [], text, sources, stop: "refusal" };

      // 保留服务端签名、工具调用和搜索结果等全部内容块。
      const reply: ApiMessage = { role: "assistant", content };
      assistant.push(reply);
      if (stop_reason === "pause_turn" && continuation < maxContinuations) {
        messages = [...messages, reply];
        continue;
      }

      // 续满五次仍暂停时，按未完成的回复处理。
      const truncated = stop_reason === "max_tokens" || stop_reason === "pause_turn";
      return { assistant, text, sources, stop: truncated ? "max_tokens" : "done" };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const detail = error instanceof Anthropic.APIError ? error.apiMessage ?? message : message;
    throw new TutorError(errorKind(error), detail);
  } finally {
    finishSearch();
  }
}

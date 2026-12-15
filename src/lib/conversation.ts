import { CHAT_START_TEXT, EXPLAIN_PREFIX, MODE_ASK, MODE_CHAT, MODE_PRACTICE } from "./prompt";
import { REQUEST_SIGNATURE, type ApiMessage, type Source, type TutorErrorKind } from "./tutor";

export type Mode = "practice" | "chat" | "ask";
export type Question = { mode: Mode; text: string; hidden: boolean };
export type Failure = Exclude<TutorErrorKind, "aborted">;
export type Reply =
  | { status: "done" | "max_tokens"; text: string; sources: Source[] }
  | { status: "stopped"; text: string }
  | { status: "refusal" }
  | { status: "error"; kind: Failure; detail: string };

export type Turn = { question: Question; reply: Reply };
export type PendingTurn = {
  question: Question;
  reply: { status: "pending"; text: string; searching: boolean };
  index: number;
};
export type Conversation = { asking: boolean; chatting: boolean; turns: Turn[]; history: ApiMessage[] };

const storageKey = "korean-learner.conversation";
export const emptyConversation: Conversation = { asking: false, chatting: false, turns: [], history: [] };

export const errorMessages: Record<Failure, string> = {
  auth: "密钥没通过验证，可能是填错了或已失效。",
  forbidden: "这把密钥没有使用权限，请换一个密钥。",
  rate_limit: "刚才发得太快了，请过十几秒再试。",
  network: "网络连不上，没收到回复。请检查网络后重试。",
  server: "Claude 那边暂时出错了，请稍后再试。",
  bad_request: "Claude 没接受这次请求。常见原因是账户余额不足；也可以点「新对话」重新开始再试。",
  unknown: "出了点问题，请再试一次。",
};

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isMode(value: unknown): value is Mode {
  return value === "practice" || value === "chat" || value === "ask";
}

function isTurn(value: unknown): value is Turn {
  if (!record(value)) return false;
  const { question, reply } = value;
  if (!record(question) || !isMode(question.mode) || typeof question.text !== "string" ||
      !question.text.trim() || typeof question.hidden !== "boolean" || !record(reply)) return false;
  if (question.hidden &&
      !(question.mode === "chat" && question.text === CHAT_START_TEXT) &&
      !(question.mode === "ask" && question.text.startsWith(EXPLAIN_PREFIX) &&
        question.text.slice(EXPLAIN_PREFIX.length).trim().length > 0)) return false;

  switch (reply.status) {
    case "done":
    case "max_tokens":
      return typeof reply.text === "string" && Array.isArray(reply.sources) &&
        reply.sources.every((s) => record(s) && typeof s.title === "string" && typeof s.url === "string");
    case "stopped":
      return typeof reply.text === "string";
    case "refusal":
      return true;
    case "error":
      return typeof reply.kind === "string" && Object.hasOwn(errorMessages, reply.kind) &&
        typeof reply.detail === "string";
    default:
      return false;
  }
}

function isHistory(value: unknown, completed: number): value is ApiMessage[] {
  if (!Array.isArray(value)) return false;
  let questions = 0;
  let awaitingReply = false;
  for (const message of value) {
    if (!record(message)) return false;
    const { role, content } = message;
    if (role === "user") {
      if (awaitingReply || typeof content !== "string" ||
          ![MODE_PRACTICE, MODE_CHAT, MODE_ASK].some(marker => content.startsWith(marker + "\n"))) return false;
      questions++;
      awaitingReply = true;
    } else if (role === "assistant" && questions) {
      // 一次搜索可能产生多条连续回复，保留原始内容块和服务端签名。
      if (typeof content !== "string" && !(Array.isArray(content) && content.every(
        (block) => record(block) && typeof block.type === "string" &&
          (block.type !== "text" || typeof block.text === "string"),
      ))) return false;
      awaitingReply = false;
    } else {
      return false;
    }
  }
  return questions === completed && !awaitingReply;
}

export function loadConversation(): Conversation {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (record(saved) && saved.signature === REQUEST_SIGNATURE &&
        typeof saved.asking === "boolean" && typeof saved.chatting === "boolean" &&
        Array.isArray(saved.turns) && saved.turns.every(isTurn)) {
      const completed = saved.turns.filter(({ reply }) =>
        reply.status === "done" || reply.status === "max_tokens",
      ).length;
      if (isHistory(saved.history, completed)) {
        return { asking: saved.asking, chatting: saved.chatting, turns: saved.turns, history: saved.history };
      }
    }
  } catch {
    // 本地存储被禁用或数据损坏时，从空白开始。
  }
  return emptyConversation;
}

export function saveConversation(conversation: Conversation) {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ ...conversation, signature: REQUEST_SIGNATURE }));
  } catch {
    // 超出容量时仍可继续当前对话。
  }
}

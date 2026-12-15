import { expect, type Page } from "@playwright/test";
import type { ApiMessage } from "../src/lib/tutor";
import {
  citations, delta, encode, errorBody, finish, key, searchEnd, searchStart, start, textEnd, textStart,
  type Event, type Stop,
} from "./stream";

export const mobile = {
  viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
};
export const desktop = {
  viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1,
};
export const keyName = "korean-learner.apiKey";
export const historyName = "korean-learner.conversation";
export const practice = (text: string) => ({ role: "user", content: "[模式:实战]\n" + text });
export const chat = (text: string) => ({ role: "user", content: "[模式:对话]\n" + text });
export const askMsg = (text: string) => ({ role: "user", content: "[模式:答疑]\n" + text });
export const explainPrefix = "讲一下这句的用法：";
export const btn = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
export const modeBar = (p: Page) => p.locator(".mode-bar");
export const modeGroup = (p: Page) => p.getByRole("radiogroup", { name: "使用方式", exact: true });
export const radio = (p: Page, name: string) => modeGroup(p).getByRole("radio", { name, exact: true });
export const field = (p: Page) => p.locator("textarea");
export const bubbles = (p: Page) => p.locator(".bubble");
export const lastReply = (p: Page) => p.locator(".reply").last();
export const calls = (p: Page) => p.evaluate(() => window.mock.calls);
export const messages = async (p: Page) => (await calls(p)).at(-1)!.messages;
export const read = (p: Page, name: string) => p.evaluate(n => localStorage.getItem(n), name);
export const opened = "（开始对话）";

type Failure = number | "network";
type State = {
  calls: { messages: ApiMessage[]; aborted: boolean }[];
  stream?: ReadableStreamDefaultController<Uint8Array>;
  failure?: { status: Failure; body: string };
  spoken: SpeechSynthesisUtterance[];
  cancellations: number;
};

declare global {
  interface Window { mock: State }
}

export async function open(p: Page, options: { keyPage?: boolean; unsupported?: boolean; noStorage?: boolean } = {}) {
  // 即使应用绕过了下面的 fetch 替身，也不能接触真实接口。
  await p.context().route("https://api.anthropic.com/**", route => route.abort("blockedbyclient"));
  await p.addInitScript(({ unsupported, noStorage }) => {
    const state: State = window.mock = { calls: [], spoken: [], cancellations: 0 };
    if (noStorage) Storage.prototype.setItem = () => { throw new DOMException("Full", "QuotaExceededError"); };
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const req = new Request(input, init);
      const url = new URL(req.url);
      if (url.origin !== "https://api.anthropic.com") return original(input, init);
      if (url.pathname !== "/v1/messages" || req.method !== "POST") throw new Error("Unexpected API request");
      const call = { messages: (await req.json()).messages, aborted: req.signal.aborted };
      state.calls.push(call);
      if (state.failure) {
        const { status, body } = state.failure;
        if (status === "network") throw new TypeError("Failed to fetch");
        return new Response(body, { status, headers: {
          "Content-Type": "application/json", "x-should-retry": "false",
        } });
      }
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          state.stream = controller;
          req.signal.addEventListener("abort", () => {
            call.aborted = true;
            controller.error(new DOMException("Aborted", "AbortError"));
            if (state.stream === controller) delete state.stream;
          }, { once: true });
        },
      });
      return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
    };

    class Utterance extends EventTarget {
      constructor(readonly text: string) { super(); }
    }
    const synth = {
      getVoices: () => [{ lang: "ko-KR" }],
      speak: (u: SpeechSynthesisUtterance) => { state.spoken.push(u); },
      cancel: () => { state.cancellations++; },
    };
    Object.defineProperty(window, "speechSynthesis", { value: unsupported ? undefined : synth });
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: unsupported ? undefined : Utterance });
  }, options);
  await p.goto("/");
  await expect(p.getByPlaceholder("粘贴 Claude 密钥")).toBeVisible();
  if (!options.keyPage) await login(p);
}

export async function login(p: Page, value = key) {
  await p.getByPlaceholder("粘贴 Claude 密钥").fill(value);
  await btn(p, "开始使用").click();
  await expect(field(p)).toBeVisible();
}

export async function speechEvent(p: Page, name: "start" | "end" | "error", error = "synthesis-failed") {
  await p.evaluate(({ name, error }) => {
    const utterance = window.mock.spoken.at(-1)!;
    const event = Object.assign(new Event(name), { utterance, error });
    utterance.dispatchEvent(event);
    const handler = utterance[("on" + name) as "onstart" | "onend" | "onerror"];
    if (handler) Reflect.apply(handler, utterance, [event]);
  }, { name, error });
}

export function speechLog(p: Page) {
  return p.evaluate(() => ({
    calls: window.mock.spoken.map(u => u.text), cancellations: window.mock.cancellations,
  }));
}

export async function fail(p: Page, status?: Failure) {
  await p.evaluate(failure => { window.mock.failure = failure; },
    status === undefined ? undefined : { status, body: status === "network" ? "" : errorBody(status) });
}

export async function push(p: Page, ...events: Event[]) {
  await p.waitForFunction(() => !!window.mock.stream);
  await p.evaluate(({ data, done }) => {
    const stream = window.mock.stream!;
    stream.enqueue(new TextEncoder().encode(data));
    if (done) {
      stream.close();
      delete window.mock.stream;
    }
  }, { data: encode(events), done: events.at(-1)?.type === "message_stop" });
  // 等待浏览器消费增量并完成绘制，避免在 React 更新前检查隐藏内容。
  await p.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

export async function send(p: Page, text: string) {
  await field(p).fill(text);
  await btn(p, "发送").click();
}

export async function reply(p: Page, text: string, stop?: Stop) {
  await push(p, start, textStart(), delta(text), ...textEnd(), ...finish(stop));
  await expect(btn(p, "发送")).toBeVisible();
}

export async function ask(p: Page, question: string, answer: string) {
  await send(p, question);
  await reply(p, answer);
}

export async function startChat(p: Page) {
  await ask(p, "안녕", "안녕하세요.");
  await btn(p, "接着用韩语聊").click();
  await reply(p, "잘 지내요?");
}

export async function search(p: Page) {
  await push(p, start, searchStart);
  await expect(p.getByText("正在网上查找…")).toBeVisible();
}
export async function answerSearch(p: Page, text: string) {
  await push(p, ...searchEnd, textStart(2), delta(text, 2), ...textEnd(2, citations), ...finish());
  await expect(btn(p, "发送")).toBeVisible();
}

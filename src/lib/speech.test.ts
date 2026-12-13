import { afterEach, beforeEach, expect, it, vi } from "vitest";

class Utterance {
  constructor(readonly text: string) {}
  lang = "";
  rate = 1;
  voice = null;
  onend?: () => void;
  onerror?: (event: { error: string }) => void;
}
const korean = { lang: "ko-KR" };
const synth = {
  speak: vi.fn<(utterance: Utterance) => void>(),
  cancel: vi.fn(),
  getVoices: () => [{ lang: "zh-CN" }, korean],
};
const spoken = (index = 0) => synth.speak.mock.calls[index]![0];

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubGlobal("speechSynthesis", synth);
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
});
afterEach(() => { vi.unstubAllGlobals(); });

it("使用韩语语音和指定语速，状态引用稳定，订阅可注销，结束后空闲", async () => {
  const { getSpeechState, speakKorean, subscribeSpeech } = await import("./speech");
  const notify = vi.fn();
  const off = subscribeSpeech(notify);
  const idle = getSpeechState();
  expect(getSpeechState()).toBe(idle);
  speakKorean("안녕", "A");
  expect(spoken()).toMatchObject({ text: "안녕", lang: "ko-KR", rate: 0.9 });
  expect(spoken().voice).toBe(korean);
  expect(getSpeechState()).not.toBe(idle);
  expect(getSpeechState().speakingId).toBe("A");
  expect(getSpeechState()).toBe(getSpeechState());
  expect(notify).toHaveBeenCalledTimes(1);
  spoken().onend!();
  expect(getSpeechState().speakingId).toBeNull();
  expect(notify).toHaveBeenCalledTimes(2);
  off();
  speakKorean("다시", "B");
  expect(notify).toHaveBeenCalledTimes(2);
});

it("再点同一段停止", async () => {
  const { speakKorean, getSpeechState } = await import("./speech");
  speakKorean("안녕", "A");
  speakKorean("안녕", "A");
  expect(synth.cancel).toHaveBeenCalledTimes(1);
  expect(synth.speak).toHaveBeenCalledTimes(1);
  expect(getSpeechState().speakingId).toBeNull();
});

it("切换朗读后忽略上一段迟到的结束事件", async () => {
  const { speakKorean, getSpeechState } = await import("./speech");
  speakKorean("안녕", "A");
  speakKorean("네", "B");
  expect(synth.cancel).toHaveBeenCalledTimes(1);
  expect(spoken(1).text).toBe("네");
  expect(getSpeechState().speakingId).toBe("B");
  spoken().onend!();
  expect(getSpeechState().speakingId).toBe("B");
  spoken(1).onend!();
  expect(getSpeechState().speakingId).toBeNull();
});

it.each(["canceled", "interrupted", "synthesis-failed", "voice-unavailable"])(
  "处理 %s 并允许再次朗读", async error => {
    const { speakKorean, getSpeechState } = await import("./speech");
    speakKorean("안녕", "A");
    spoken().onerror!({ error });
    const problem = ["canceled", "interrupted"].includes(error) ? null : "failed";
    expect(getSpeechState()).toEqual({ speakingId: null, problem });
    speakKorean("네", "B");
    expect(getSpeechState()).toEqual({ speakingId: "B", problem: null });
    spoken(1).onend!();
    expect(getSpeechState().problem).toBeNull();
  },
);

it("没有 speechSynthesis 时提示不支持且调用安全", async () => {
  vi.stubGlobal("speechSynthesis", undefined);
  const { getSpeechState, speakKorean } = await import("./speech");
  expect(getSpeechState().problem).toBe("unsupported");
  expect(() => speakKorean("안녕", "A")).not.toThrow();
  expect(getSpeechState()).toEqual({ speakingId: null, problem: "unsupported" });
});

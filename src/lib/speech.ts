export type SpeechState = {
  speakingId: string | null;
  problem: "unsupported" | "failed" | null;
};

function supportsSpeech(): boolean {
  return typeof window !== "undefined" && !!window.speechSynthesis &&
    typeof SpeechSynthesisUtterance !== "undefined";
}

const listeners = new Set<() => void>();
let state: SpeechState = {
  speakingId: null,
  problem: supportsSpeech() ? null : "unsupported",
};
let current: SpeechSynthesisUtterance | null = null;

export function getSpeechState(): SpeechState {
  return state;
}

export function subscribeSpeech(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function updateState(speakingId: string | null, problem: SpeechState["problem"]): void {
  if (state.speakingId === speakingId && state.problem === problem) return;
  state = { speakingId, problem };
  for (const listener of listeners) listener();
}

function cancelCurrent(): void {
  if (!current) return;
  // cancel 后旧语音仍可能发来结束或错误事件。
  current = null;
  window.speechSynthesis?.cancel();
}

export function stopSpeaking(): void {
  cancelCurrent();
  updateState(null, state.problem);
}

/** 再点正在朗读的片段会停止，点另一个片段会切换。 */
export function speakKorean(text: string, id: string): void {
  if (!supportsSpeech()) {
    current = null;
    updateState(null, "unsupported");
    return;
  }
  if (state.speakingId === id) {
    stopSpeaking();
    return;
  }

  try {
    cancelCurrent();
    const synthesis = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "ko-KR";
    utterance.rate = 0.9;
    const voice = synthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith("ko"));
    if (voice) utterance.voice = voice;

    function finish(problem: SpeechState["problem"]) {
      if (current !== utterance) return;
      current = null;
      updateState(null, problem);
    }
    utterance.onend = () => finish(null);
    utterance.onerror = ({ error }) => {
      finish(error === "canceled" || error === "interrupted" ? null : "failed");
    };
    current = utterance;
    synthesis.speak(utterance);
    if (current === utterance) updateState(id, null);
  } catch {
    current = null;
    updateState(null, "failed");
  }
}

import { useEffect, useRef, useState } from "react";
import {
  emptyConversation, loadConversation, saveConversation,
  type PendingTurn, type Question, type Reply, type Turn,
} from "./lib/conversation";
import { buildUserContent, CHAT_START_TEXT, SYSTEM_PROMPT } from "./lib/prompt";
import { runTurn, TutorError, type ApiMessage } from "./lib/tutor";

export function useConversation(apiKey: string | null) {
  const [conversation, setConversation] = useState(loadConversation);
  const [pending, setPending] = useState<PendingTurn | null>(null);
  const active = useRef<AbortController | null>(null);
  const { turns, asking, chatting, history } = conversation;

  useEffect(() => saveConversation(conversation), [conversation]);
  useEffect(() => () => active.current?.abort(), []);

  function finish(index: number, turn: Turn, additions: ApiMessage[] = []) {
    active.current = null;
    setPending(null);
    setConversation((previous) => {
      const turns = previous.turns.slice();
      turns[index] = turn;
      return { ...previous, turns, history: previous.history.concat(additions) };
    });
  }

  async function send(input: Question, index = turns.length) {
    if (!apiKey || active.current) return;
    if (input.mode === "chat" && input.hidden) {
      setConversation(previous => ({ ...previous, asking: false, chatting: true }));
    }
    const question = { ...input, text: input.text.trim() };
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    const user: ApiMessage = {
      role: "user",
      content: buildUserContent(question.mode, question.text),
    };
    let text = "";
    function update(searching: boolean) {
      if (!signal.aborted) {
        setPending({ index, question, reply: { status: "pending", text, searching } });
      }
    }
    update(false);
    try {
      const result = await runTurn({
        apiKey,
        system: SYSTEM_PROMPT,
        messages: [...history, user],
        signal,
        events: {
          onText(delta) {
            text += delta;
            update(false);
          },
          onSearching: update,
        },
      });
      if (signal.aborted) return;
      const { stop, sources, assistant } = result;
      if (stop === "refusal") {
        finish(index, { question, reply: { status: "refusal" } });
      } else {
        const reply: Reply = { status: stop, text: result.text, sources };
        finish(index, { question, reply }, [user, ...assistant]);
      }
    } catch (error) {
      if (signal.aborted) return;
      const kind = error instanceof TutorError ? error.kind : "unknown";
      const reply: Reply = kind === "aborted" ? { status: "stopped", text } : {
        status: "error", kind,
        detail: kind === "bad_request" && error instanceof TutorError ? error.message : "",
      };
      finish(index, { question, reply });
    }
  }

  function stop() {
    if (!pending || !active.current) return;
    active.current.abort();
    finish(pending.index, {
      question: pending.question,
      reply: { status: "stopped", text: pending.reply.text },
    });
  }

  function reset() {
    active.current?.abort();
    active.current = null;
    setPending(null);
    setConversation(previous => ({ ...emptyConversation, asking: previous.asking }));
  }

  function setAsking(asking: boolean) {
    setConversation(previous => ({ ...previous, asking }));
  }

  function startChat() {
    void send({ mode: "chat", text: CHAT_START_TEXT, hidden: true });
  }

  function exitChat() {
    setConversation(previous => ({ ...previous, chatting: false }));
  }

  const visible: (Turn | PendingTurn)[] = turns.slice();
  if (pending) visible[pending.index] = pending;
  return { asking, chatting, setAsking, visible, pending, send, stop, reset, startChat, exitChat };
}

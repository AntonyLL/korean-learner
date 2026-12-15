import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Composer } from "./Composer";
import { Icon } from "./Icon";
import { KeyDialog, KeyPage } from "./KeyForm";
import { ReplyCard } from "./ReplyCard";
import { clearApiKey, loadApiKey, saveApiKey } from "./lib/apiKey";
import type { Question } from "./lib/conversation";
import { hasHanzi, isKoreanOnly, splitKorean } from "./lib/korean";
import { EXPLAIN_PREFIX } from "./lib/prompt";
import { getSpeechState, speakKorean, stopSpeaking, subscribeSpeech } from "./lib/speech";
import { useConversation } from "./useConversation";
import "./style.css";

// 部分手机弹出键盘时只缩小可视区域，布局视口的高度仍保持不变。
function useKeyboardViewport() {
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const style = document.documentElement.style;
    const resize = () => {
      if (viewport.scale !== 1) return;
      style.setProperty("--view-height", viewport.height + "px");
      style.setProperty("--view-top", viewport.offsetTop + "px");
    };
    resize();
    viewport.addEventListener("resize", resize);
    viewport.addEventListener("scroll", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
      viewport.removeEventListener("scroll", resize);
      style.removeProperty("--view-height");
      style.removeProperty("--view-top");
    };
  }, []);
}

// 末尾标记的底边距可视区不超过 40px 时，只剩留白，不再渐隐。
function observeConversationEnd(end: HTMLDivElement | null) {
  if (!end) return;
  const area = end.parentElement!;
  const observer = new IntersectionObserver(entries => {
    area.classList.toggle("has-more", entries.at(-1)!.intersectionRatio < 1);
  }, { root: area, rootMargin: "0px 0px 40px", threshold: 1 });
  observer.observe(end);
  return () => observer.disconnect();
}

export default function App() {
  const [apiKey, setApiKey] = useState(loadApiKey);
  const [editing, setEditing] = useState(false);
  const [updated, setUpdated] = useState(false);
  const { visible, asking, chatting, setAsking, pending, send, stop, reset, startChat, exitChat } = useConversation(apiKey);
  const { speakingId, problem } = useSyncExternalStore(subscribeSpeech, getSpeechState);
  const [attempted, setAttempted] = useState(false);
  const scroller = useRef<HTMLElement>(null);
  const follow = useRef(true);
  const anchor = useRef<{ question: Question; atBubble: boolean } | null>(null);
  const mode = asking ? "ask" : chatting ? "chat" : "practice";
  const latest = visible.at(-1);
  const latestQuestion = latest?.question;
  const busy = !!pending;

  useKeyboardViewport();

  useEffect(() => {
    if (!updated) return;
    const timer = window.setTimeout(() => setUpdated(false), 2000);
    return () => window.clearTimeout(timer);
  }, [updated]);

  useLayoutEffect(() => {
    const area = scroller.current;
    if (!area) return;
    const stopFollowing = () => { follow.current = false; };
    let touch: { id: number; y: number } | null = null;
    const onTouchStart = (event: TouchEvent) => {
      const point = event.changedTouches[0];
      if (!touch && point) touch = { id: point.identifier, y: point.clientY };
    };
    const onTouchChange = (event: TouchEvent) => {
      if (!touch) return;
      for (const point of event.changedTouches) {
        if (point.identifier !== touch.id) continue;
        if (event.type !== "touchmove") touch = null;
        else if (Math.abs(point.clientY - touch.y) > 8) stopFollowing();
        return;
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.target === area) stopFollowing();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof Element) {
        if (target.closest("input, textarea, dialog")) return;
        if (event.key === " " && target.closest("button, a[href], select, summary, [role='button']")) return;
      }
      if (["PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown", " "].includes(event.key)) stopFollowing();
    };
    area.addEventListener("wheel", stopFollowing, { passive: true });
    area.addEventListener("touchstart", onTouchStart, { passive: true });
    area.addEventListener("touchmove", onTouchChange, { passive: true });
    area.addEventListener("touchend", onTouchChange, { passive: true });
    area.addEventListener("touchcancel", onTouchChange, { passive: true });
    area.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      area.removeEventListener("wheel", stopFollowing);
      area.removeEventListener("touchstart", onTouchStart);
      area.removeEventListener("touchmove", onTouchChange);
      area.removeEventListener("touchend", onTouchChange);
      area.removeEventListener("touchcancel", onTouchChange);
      area.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [apiKey]);

  useLayoutEffect(() => {
    const area = scroller.current;
    if (!area) return;
    const list = area.querySelector(".messages");
    const bubbles = area.querySelectorAll(".bubble");
    const bubble = bubbles[bubbles.length - 1];
    // 隐藏的提问没有气泡，但每一轮都以回复卡片结束。
    const card = list?.lastElementChild;
    const position = () => {
      if (!follow.current) return;
      if (!list || !bubble || !card || !latestQuestion) {
        anchor.current = null;
        area.scrollTop = area.scrollHeight;
        return;
      }
      const bubbleTop = bubble.getBoundingClientRect().top;
      const cardTop = card.getBoundingClientRect().top;
      // 同一轮从生成到结束共用提问对象，键盘和输入框改变高度时不切换锚点。
      if (anchor.current?.question !== latestQuestion) {
        anchor.current = {
          question: latestQuestion,
          atBubble: cardTop - bubbleTop <= area.getBoundingClientRect().height / 2,
        };
      }
      const top = anchor.current.atBubble
        ? bubbleTop - parseFloat(getComputedStyle(list).paddingTop)
        : cardTop - 28; // 跨过 16px 的间距，露出上一条的底部 12px。
      // 浏览器会把超出滚动范围的位置限制在底部，短回复自然贴底。
      area.scrollTop = top - list.getBoundingClientRect().top;
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(area);
    if (busy && list) observer.observe(list);
    return () => observer.disconnect();
  }, [apiKey, latestQuestion, busy]);

  const play = useCallback((text: string, id: string) => {
    setAttempted(true);
    speakKorean(text, id);
  }, []);

  function save(key: string) {
    saveApiKey(key);
    setApiKey(key);
    setEditing(false);
    setUpdated(editing);
  }

  function clear() {
    stop();
    stopSpeaking();
    setAttempted(false);
    setEditing(false);
    setUpdated(false);
    clearApiKey();
    setApiKey(null);
    follow.current = true;
  }

  function newConversation() {
    reset();
    stopSpeaking();
    setAttempted(false);
    follow.current = true;
  }

  function explain(translation: string) {
    follow.current = true;
    void send({ mode: "ask", text: EXPLAIN_PREFIX + translation, hidden: true });
  }

  if (!apiKey) return <KeyPage onSave={save} />;

  return (
    <>
      <header>
        <div className="topbar">
          <h1>韩语学习器</h1>
          <button disabled={!latest} onClick={newConversation}><Icon name="plus" />新对话</button>
          <button onClick={() => setEditing(true)}><Icon name="key" />密钥</button>
        </div>
      </header>
      {updated && <div className="toast" role="status">密钥已更新</div>}
      <main className="conversation" ref={scroller}>
        {!latest ? (
          <div className="empty">
            <h2>{asking ? "想弄懂什么，直接问我" : "想说哪句，直接发给我"}</h2>
            <p>{asking ? "可以问词义区别、语法怎么用" : "发中文，直接给你韩语说法"}</p>
            <p>{asking ? "也可以问某句怎么说，我会连用法一起讲" : "发韩语，帮你看对不对，还能接着聊"}</p>
          </div>
        ) : (
          <div className="messages">
            {visible.map(({ question, reply }, index) => {
              const isLatest = index === visible.length - 1;
              const finishedPractice = isLatest && !pending && reply.status === "done" &&
                question.mode === "practice" && !question.hidden;
              const canChat = finishedPractice && !chatting && isKoreanOnly(question.text);
              return (
                <Fragment key={index}>
                  {!question.hidden && (
                    <div className="bubble">
                      {splitKorean(question.text).map((part, i) => part.kind === "korean"
                        ? <span lang="ko" key={i}>{part.text}</span>
                        : part.text)}
                    </div>
                  )}
                  <ReplyCard index={index} question={question} reply={reply} isLatest={isLatest}
                    speakingId={speakingId} onPlay={play}
                    onRetry={() => { follow.current = true; void send(question, index); }}
                    onEditKey={() => setEditing(true)}
                    onExplain={finishedPractice && hasHanzi(question.text) ? explain : undefined}
                    onChat={canChat ? () => { follow.current = true; startChat(); } : undefined}
                  />
                </Fragment>
              );
            })}
          </div>
        )}
        <div className="conversation-end" ref={observeConversationEnd} aria-hidden="true" />
      </main>
      <Composer mode={mode} chatPaused={asking && chatting} onSetAsking={setAsking} busy={busy}
        problem={attempted ? problem : null} onDismiss={() => setAttempted(false)}
        onExitChat={exitChat} onStop={stop}
        onSend={(text) => {
          follow.current = true;
          void send({ text, mode, hidden: false });
        }}
      />
      {editing && <KeyDialog apiKey={apiKey} onSave={save} onClose={() => setEditing(false)} onClear={clear} />}
    </>
  );
}

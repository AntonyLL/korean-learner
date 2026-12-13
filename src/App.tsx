import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Composer } from "./Composer";
import { Icon } from "./Icon";
import { KeyDialog, KeyPage } from "./KeyForm";
import { ReplyCard } from "./ReplyCard";
import { clearApiKey, loadApiKey, saveApiKey } from "./lib/apiKey";
import { isKoreanOnly, splitKorean } from "./lib/korean";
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

export default function App() {
  const [apiKey, setApiKey] = useState(loadApiKey);
  const [editing, setEditing] = useState(false);
  const [updated, setUpdated] = useState(false);
  const { visible, mode, pending, send, stop, reset, startChat, exitChat } = useConversation(apiKey);
  const { speakingId, problem } = useSyncExternalStore(subscribeSpeech, getSpeechState);
  const [attempted, setAttempted] = useState(false);
  const scroller = useRef<HTMLElement>(null);
  const follow = useRef(true);
  const chat = mode === "chat";
  const latest = visible.at(-1);

  useKeyboardViewport();

  useEffect(() => {
    if (!updated) return;
    const timer = window.setTimeout(() => setUpdated(false), 2000);
    return () => window.clearTimeout(timer);
  }, [updated]);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const stickToBottom = () => {
      if (follow.current) element.scrollTop = element.scrollHeight;
    };
    stickToBottom();
    const observer = new ResizeObserver(stickToBottom);
    observer.observe(element);
    return () => observer.disconnect();
  }, [apiKey]);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (element && follow.current) element.scrollTop = element.scrollHeight;
  }, [latest, pending, chat]);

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
      <main className="conversation" ref={scroller} onScroll={({ currentTarget: area }) => {
        follow.current = area.scrollHeight - area.scrollTop - area.clientHeight <= 80;
      }}>
        {!latest ? (
          <div className="empty">
            <h2>想说哪句，直接发给我</h2>
            <p>发中文，直接给你韩语说法</p>
            <p>发韩语，帮你看对不对，还能接着聊</p>
          </div>
        ) : (
          <div className="messages">
            {visible.map(({ question, reply }, index) => {
              const isLatest = index === visible.length - 1;
              const canChat = !chat && !pending && isLatest &&
                reply.status === "done" && isKoreanOnly(question.text);
              return (
                <Fragment key={index}>
                  {!question.opening && (
                    <div className="bubble">
                      {splitKorean(question.text).map((part, i) => part.kind === "korean"
                        ? <span lang="ko" key={i}>{part.text}</span>
                        : part.text)}
                    </div>
                  )}
                  <ReplyCard index={index} reply={reply} isLatest={isLatest}
                    speakingId={speakingId} onPlay={play}
                    onRetry={() => void send(question, index)}
                    onEditKey={() => setEditing(true)}
                    onChat={canChat ? () => { follow.current = true; startChat(); } : undefined}
                  />
                </Fragment>
              );
            })}
          </div>
        )}
      </main>
      <Composer chat={chat} busy={!!pending}
        problem={attempted ? problem : null} onDismiss={() => setAttempted(false)}
        onExitChat={exitChat} onStop={stop}
        onSend={(text) => {
          follow.current = true;
          void send({ text, mode, opening: false });
        }}
      />
      {editing && <KeyDialog apiKey={apiKey} onSave={save} onClose={() => setEditing(false)} onClear={clear} />}
    </>
  );
}

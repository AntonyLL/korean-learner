import { useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import type { SpeechState } from "./lib/speech";

type Props = {
  chat: boolean;
  busy: boolean;
  problem: SpeechState["problem"];
  onDismiss: () => void;
  onExitChat: () => void;
  onSend: (text: string) => void;
  onStop: () => void;
};

export function Composer({ chat, busy, problem, onDismiss, onExitChat, onSend, onStop }: Props) {
  const [value, setValue] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const input = field.current!;
    function resize() {
      // 缩成一行时，临时出现的滚动条会挤窄文字，导致多算行数。
      const overflowY = input.style.overflowY;
      input.style.overflowY = "hidden";
      input.rows = 1;
      // 采用实际排版的行高，避免长文滚动时累积小数像素误差。
      const lineHeight = input.getBoundingClientRect().height;
      input.rows = Math.max(1, Math.min(4, Math.round(input.scrollHeight / lineHeight)));
      input.style.overflowY = overflowY;
    }
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [value]);

  function submit() {
    if (busy || !value.trim()) return;
    onSend(value);
    setValue("");
    if (window.matchMedia("(pointer: coarse)").matches) field.current?.blur();
  }

  return (
    <footer>
      {chat && (
        <div className="chat-status">
          <div className="chat-status-inner">
            韩语对话中
            <button onClick={onExitChat}><span>退出对话</span></button>
          </div>
        </div>
      )}
      <div className="composer-area">
        {problem && (
          <div className="speech-alert" role="alert">
            <p>{problem === "unsupported"
              ? "这个浏览器不支持朗读，请换用手机自带的浏览器打开。"
              : "没能读出来。请在系统设置里添加韩语语音，或换一台设备试试。"}</p>
            <button aria-label="关闭提示" onClick={onDismiss}><Icon name="close" size={18} /></button>
          </div>
        )}
        <div className="composer">
          <label className="input-shell">
            <textarea
              ref={field} value={value} rows={1}
              aria-label="消息"
              placeholder={chat ? "用韩语回复" : "输入中文或韩语"}
              onChange={(event) => setValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing ||
                    event.keyCode === 229 || !window.matchMedia("(pointer: fine)").matches) return;
                event.preventDefault();
                submit();
              }}
            />
          </label>
          <button className="primary send" disabled={!busy && !value.trim()}
            aria-label={busy ? "停止生成" : "发送"} onClick={busy ? onStop : submit}>
            {busy ? <Icon name="stop" size={14} /> : <Icon name="send" size={20} />}
          </button>
        </div>
      </div>
    </footer>
  );
}

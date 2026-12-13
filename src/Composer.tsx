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
    input.style.height = "auto";
    input.style.height = input.scrollHeight + 2 + "px";
  }, [value]);

  function submit() {
    if (busy || !value.trim()) return;
    onSend(value);
    setValue("");
    if (window.matchMedia("(pointer: coarse)").matches) field.current?.blur();
  }

  return (
    <footer>
      {problem && (
        <div className="speech-alert" role="alert">
          <p>{problem === "unsupported"
            ? "这个浏览器不支持朗读，请换用手机自带的浏览器打开。"
            : "没能读出来。这台设备可能没有韩语语音：到系统设置里添加韩语朗读语音，或换一台设备试试。"}</p>
          <button aria-label="关闭提示" onClick={onDismiss}><Icon name="close" size={18} /></button>
        </div>
      )}
      {chat && (
        <div className="chat-status">
          韩语对话中
          <button onClick={onExitChat}>退出对话</button>
        </div>
      )}
      <div className="composer">
        <textarea
          ref={field} value={value} rows={1}
          placeholder={chat ? "用韩语回复" : "输入中文或韩语"}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing ||
                event.keyCode === 229 || !window.matchMedia("(pointer: fine)").matches) return;
            event.preventDefault();
            submit();
          }}
        />
        <button className="primary send" disabled={!busy && !value.trim()}
          aria-label={busy ? "停止生成" : "发送"} onClick={busy ? onStop : submit}>
          {busy ? <Icon name="stop" size={14} /> : <Icon name="send" size={20} />}
        </button>
      </div>
    </footer>
  );
}

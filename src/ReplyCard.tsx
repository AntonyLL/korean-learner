import { memo, useState } from "react";
import { Icon } from "./Icon";
import { errorMessages, type PendingTurn, type Turn } from "./lib/conversation";
import { splitKorean } from "./lib/korean";
import { parseReply, streamingBody } from "./lib/reply";
import type { Source } from "./lib/tutor";

type Playback = { speakingId: string | null; onPlay: (text: string, id: string) => void };

function Korean({ text, id, kind, speakingId, onPlay }: Playback & {
  text: string; id: string; kind: "block" | "inline";
}) {
  const playing = speakingId === id;
  const icon = <Icon name={playing ? "wave" : "speaker"} size={kind === "block" ? 22 : 13} />;
  return (
    <button className="korean" lang="ko" data-kind={kind} aria-label={"朗读：" + text}
      aria-pressed={playing} onClick={() => onPlay(text, id)}>
      {kind === "block" ? <>{icon}<span>{text}</span></> : <>{text}{icon}</>}
    </button>
  );
}

const Body = memo(function Body({ text, index, speakingId, onPlay }: Playback & {
  text: string; index: number;
}) {
  return text.split(/\r?\n/).map((line, row) => {
    if (!line.trim()) return <div className="paragraph-gap" key={row} />;
    const parts = splitKorean(line.trim());
    const whole = parts.length === 1 && parts[0]?.kind === "korean";
    const hasKorean = parts.some((part) => part.kind === "korean");
    return (
      <div className={hasKorean && !whole ? "mixed" : undefined} key={row}>
        {parts.map((part, col) => part.kind === "text" ? part.text : (
          <Korean key={col} kind={whole ? "block" : "inline"} text={part.text}
            id={`ko-${index}-${row}-${col}`} speakingId={speakingId} onPlay={onPlay} />
        ))}
      </div>
    );
  });
});

function SourceLink({ source }: { source: Source }) {
  let url: URL;
  try {
    url = new URL(source.url);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  return (
    <a href={source.url} target="_blank" rel="noopener noreferrer">
      <span>{source.title}</span>
      <span className="secondary">{url.hostname}</span>
    </a>
  );
}

function Sources({ list }: { list: Source[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="sources">
      <button className="toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        参考了 {list.length} 个网页<Icon name="down" size={14} />
      </button>
      {open && list.map((source) => <SourceLink key={source.url} source={source} />)}
    </div>
  );
}

function Progress({ searching }: { searching: boolean }) {
  return (
    <div className="progress" role="status">
      {searching ? <><span className="spinner" />正在网上查找…</> : (
        <><span className="dots"><i /><i /><i /></span>正在想…</>
      )}
    </div>
  );
}

type Props = Playback & {
  index: number;
  reply: Turn["reply"] | PendingTurn["reply"];
  busy: boolean;
  onRetry: () => void;
  onEditKey: () => void;
  onChat?: () => void;
};

export function ReplyCard({ index, reply, busy, onRetry, onEditKey, onChat, speakingId, onPlay }: Props) {
  const [expanded, setExpanded] = useState(false);

  if (reply.status === "error") {
    const edit = reply.kind === "auth" || reply.kind === "forbidden";
    return (
      <div className="error" role="alert">
        <p>{errorMessages[reply.kind]}</p>
        {reply.kind === "bad_request" && <small>{reply.detail}</small>}
        <button disabled={!edit && busy} onClick={edit ? onEditKey : onRetry}>
          {edit ? "修改密钥" : "再试一次"}
        </button>
      </div>
    );
  }
  if (reply.status === "refusal") {
    return <div className="reply">这句没能回答，换个说法再试试。</div>;
  }

  const pending = reply.status === "pending";
  const { body, gloss } = pending
    ? { body: streamingBody(reply.text), gloss: null }
    : parseReply(reply.text);
  return (
    <div className="reply">
      {body && (pending ? <div className="stream">{body}</div> : (
        <Body text={body} index={index} speakingId={speakingId} onPlay={onPlay} />
      ))}
      {pending && (reply.searching || !body) && <Progress searching={reply.searching} />}
      {gloss !== null && (
        <div>
          <button className="toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? "收起中文" : "查看中文"}<Icon name="down" size={14} />
          </button>
          {expanded && <p className="gloss">{gloss}</p>}
        </div>
      )}
      {"sources" in reply && reply.sources.length > 0 && <Sources list={reply.sources} />}
      {reply.status === "stopped" && <small>已停止</small>}
      {reply.status === "max_tokens" && <small>回复没写完</small>}
      {onChat && <button className="primary start-chat" onClick={onChat}>接着用韩语聊</button>}
    </div>
  );
}

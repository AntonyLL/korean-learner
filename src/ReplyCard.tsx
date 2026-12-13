import { memo, useState } from "react";
import { Icon } from "./Icon";
import { errorMessages, type PendingTurn, type Turn } from "./lib/conversation";
import { hasKorean, isKoreanOnly, splitKorean } from "./lib/korean";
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
      {kind === "block" ? <>{icon}<span>{text}</span></> : <><span>{text}</span>{icon}</>}
    </button>
  );
}

const openingMarks = /[“‘（「『【《(]+$/;
const closingMarks = /^[，。、；：？！…”’）」』】》,.;:?!)]+/;

const Body = memo(function Body({ text, index, speakingId, onPlay }: Playback & {
  text: string; index: number;
}) {
  return text.split(/\r?\n/).map((raw, row) => {
    const line = raw.trim();
    if (!line) return <div className="paragraph-gap" key={row} />;
    if (!hasKorean(line)) return <div key={row}>{line}</div>;
    if (isKoreanOnly(line)) {
      return (
        <div key={row}>
          <Korean kind="block" text={line} id={`ko-${index}-${row}-0`} speakingId={speakingId} onPlay={onPlay} />
        </div>
      );
    }
    const parts = splitKorean(line);
    return (
      <div className="mixed" key={row}>
        {parts.map((part, col) => {
          if (part.kind === "text") {
            // 相邻的标点随按钮排版，仍留在朗读范围外。
            let plain = part.text;
            if (col > 0) plain = plain.replace(closingMarks, "");
            if (col < parts.length - 1) plain = plain.replace(openingMarks, "");
            return plain;
          }
          return (
            <span className="inline-group" key={col}>
              {parts[col - 1]?.text.match(openingMarks)?.[0]}
              <Korean kind="inline" text={part.text} id={`ko-${index}-${row}-${col}`}
                speakingId={speakingId} onPlay={onPlay} />
              {parts[col + 1]?.text.match(closingMarks)?.[0]}
            </span>
          );
        })}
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
  isLatest: boolean;
  onRetry: () => void;
  onEditKey: () => void;
  onChat?: () => void;
};

export function ReplyCard({ index, reply, isLatest, onRetry, onEditKey, onChat, speakingId, onPlay }: Props) {
  const [expanded, setExpanded] = useState(false);

  if (reply.status === "error") {
    const edit = reply.kind === "auth" || reply.kind === "forbidden";
    return (
      <div className="error" role="alert">
        <p>{errorMessages[reply.kind]}</p>
        {reply.kind === "bad_request" && <small>{reply.detail}</small>}
        {isLatest && (
          <button onClick={edit ? onEditKey : onRetry}>
            {edit ? "修改密钥" : "再试一次"}
          </button>
        )}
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
      {onChat && <button className="start-chat" onClick={onChat}>接着用韩语聊</button>}
    </div>
  );
}

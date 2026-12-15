import { Fragment, memo, useState } from "react";
import { Icon } from "./Icon";
import { errorMessages, type PendingTurn, type Question, type Turn } from "./lib/conversation";
import { hasKorean, isKoreanOnly, splitKorean } from "./lib/korean";
import { parseReply, streamingBody } from "./lib/reply";
import type { Source } from "./lib/tutor";

type Playback = { speakingId: string | null; onPlay: (text: string, id: string) => void };

function Korean({ text, id, kind, speakingId, onPlay }: Playback & {
  text: string; id: string; kind: "block" | "example" | "inline";
}) {
  const playing = speakingId === id;
  const size = { block: 22, example: 18, inline: 13 }[kind];
  const icon = <Icon name={playing ? "wave" : "speaker"} size={size} />;
  return (
    <button className="korean" lang="ko" data-kind={kind} aria-label={"朗读：" + text}
      aria-pressed={playing} onClick={() => onPlay(text, id)}>
      {kind === "inline" ? <><span>{text}</span>{icon}</> : <>{icon}<span>{text}</span></>}
    </button>
  );
}

const openingMarks = /[“‘（「『【《(]+$/;
const closingMarks = /^[，。、；：？！…”’）」』】》,.;:?!)]+/;
const lineLabel = /^\p{Script=Han}{2,7}：(?=.)/u;

function LabeledText({ text, line = text }: { text: string; line?: string }) {
  const label = line.match(lineLabel)?.[0];
  if (!label) return text;
  return <><span className="secondary">{label}</span>{text.slice(label.length)}</>;
}

const Body = memo(function Body({ text, question, index, speakingId, onPlay, onExplain }: Playback & {
  text: string; question: Question; index: number; onExplain?: (translation: string) => void;
}) {
  const lines = text.split(/\r?\n/).map(line => line.trim());
  const allKorean = lines.every(line => !line || isKoreanOnly(line));
  const koreanChat = question.mode === "chat" && (question.hidden || isKoreanOnly(question.text));
  let correction = -1;
  if (question.mode === "practice" && hasKorean(question.text)) {
    const first = lines.findIndex(isKoreanOnly);
    // 中韩混合提问时，只有整条回复恰好有一行独占韩文，才把那一行当作点评主句。
    if (first >= 0 && (isKoreanOnly(question.text) || !lines.slice(first + 1).some(isKoreanOnly))) {
      correction = first;
    }
  }
  const rows = lines.map((line, row) => {
    if (!line) return correction >= 0 ? null : <div className="paragraph-gap" key={row} />;
    if (!hasKorean(line)) return <div className="reply-text" key={row}><LabeledText text={line} /></div>;
    if (isKoreanOnly(line)) {
      const heading = question.mode === "ask" &&
        lineLabel.test(lines[row + 1] ?? "") && lineLabel.test(lines[row + 2] ?? "");
      const block = allKorean || koreanChat || row === correction || (row === 0 && !heading);
      const kind = block ? "block" : heading ? "inline" : "example";
      const button = (
        <Korean key={row} kind={kind} text={line} id={`ko-${index}-${row}-0`} speakingId={speakingId} onPlay={onPlay} />
      );
      return heading ? <div className="reply-text heading" key={row}>{button}</div> : button;
    }
    const parts = splitKorean(line);
    const entry = parts[0]?.kind === "korean" && parts[1]?.kind === "text" && /^[：:]/.test(parts[1].text);
    return (
      <div className={entry ? "reply-text mixed entry" : "reply-text mixed"} key={row}>
        {parts.map((part, col) => {
          if (part.kind === "text") {
            // 相邻的标点随按钮排版，仍留在朗读范围外。
            let plain = part.text;
            if (col > 0) plain = plain.replace(closingMarks, "");
            if (col < parts.length - 1) plain = plain.replace(openingMarks, "");
            return col === 0 ? <LabeledText key={col} text={plain} line={line} /> : plain;
          }
          const before = parts[col - 1]?.text ?? "";
          const after = parts[col + 1]?.text ?? "";
          return (
            <Fragment key={col}>
              {/[\p{L}\p{N}]$/u.test(before) && " "}
              <span className="inline-group">
                {before.match(openingMarks)?.[0]}
                <Korean kind="inline" text={part.text} id={`ko-${index}-${row}-${col}`}
                  speakingId={speakingId} onPlay={onPlay} />
                {after.match(closingMarks)?.[0]}
              </span>
              {/^[\p{L}\p{N}]/u.test(after) && " "}
            </Fragment>
          );
        })}
      </div>
    );
  });
  return (
    <>
      {rows}
      {onExplain && allKorean && (
        <button className="explain" onClick={() => onExplain(lines.filter(Boolean).join(" "))}>讲一下用法</button>
      )}
    </>
  );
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
  question: Question;
  reply: Turn["reply"] | PendingTurn["reply"];
  isLatest: boolean;
  onRetry: () => void;
  onEditKey: () => void;
  onChat?: () => void;
  onExplain?: (translation: string) => void;
};

export function ReplyCard({
  index, question, reply, isLatest, onRetry, onEditKey, onChat, onExplain, speakingId, onPlay,
}: Props) {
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
        <Body text={body} question={question} index={index} speakingId={speakingId} onPlay={onPlay} onExplain={onExplain} />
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

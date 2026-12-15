export type TextPart = { kind: "text"; text: string } | { kind: "korean"; text: string };

const hangulRanges = "\uAC00-\uD7A3\u1100-\u11FF\u3130-\u318F";
const hangul = new RegExp("[" + hangulRanges + "]");
const hanzi = /\p{Script=Han}/u;

const startChars = hangulRanges + "A-Za-z0-9";
const endChars = startChars + ".?!~…";
const runs = new RegExp("[" + endChars + " ,'\"%·-]+", "g");
const validStart = new RegExp("[" + startChars + "]");
const validEnd = new RegExp("[" + endChars + "]");

/** 切分一行文字，保留原文中的所有字符。 */
export function splitKorean(line: string): TextPart[] {
  const parts: TextPart[] = [];
  let cursor = 0;
  for (const match of line.matchAll(runs)) {
    const run = match[0];
    if (!hangul.test(run)) continue;

    const start = match.index + run.search(validStart);
    let end = match.index + run.length;
    while (!validEnd.test(line.charAt(end - 1))) end--;

    // 两段韩文之间的全部字符（包括修剪掉的标点）合并为一段。
    if (cursor < start) parts.push({ kind: "text", text: line.slice(cursor, start) });
    parts.push({ kind: "korean", text: line.slice(start, end) });
    cursor = end;
  }
  if (cursor < line.length) parts.push({ kind: "text", text: line.slice(cursor) });
  return parts;
}

export function hasKorean(text: string): boolean {
  return hangul.test(text);
}

export function hasHanzi(text: string): boolean {
  return hanzi.test(text);
}

export function isKoreanOnly(text: string): boolean {
  return hasKorean(text) && !hasHanzi(text);
}

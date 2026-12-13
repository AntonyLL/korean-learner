// 流式阶段只显示第一个中文段之前的正文，标签也可能横跨多个分片。
export function streamingBody(text: string): string {
  return text.replace(/<zh[\s\S]*$|<z?$/, "").trim();
}

export function parseReply(text: string): { body: string; gloss: string | null } {
  const translations: string[] = [];
  const body = text.replace(/<zh>([\s\S]*?)(?:<\/zh>|$)/g, (_, gloss: string) => {
    translations.push(gloss.trim());
    return "";
  });
  return { body: streamingBody(body), gloss: translations.length ? translations.join("\n") : null };
}

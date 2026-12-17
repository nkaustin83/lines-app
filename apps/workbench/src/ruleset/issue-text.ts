// An issue's words, as its author wrote them in markdown, read into blocks for the label page to show as an issue: headings, code as
// code, lists, quotes. Nate's look, Dec 16: "When i hit label cases, the bug was the output." An issue that is itself a bug report,
// shown raw under the rule's question, read as Lines' own error. Nothing here is ever HTML: an issue comes from a public repo, so its
// words are only ever text, and a link is kept only when it is https.

export type Inline = { kind: "text" | "code" | "strong"; text: string } | { kind: "link"; text: string; href: string };
export type Block =
  | { kind: "heading"; level: number; inline: Inline[] }
  | { kind: "paragraph"; inline: Inline[] }
  | { kind: "code"; lang: string; text: string }
  | { kind: "list"; ordered: boolean; items: Inline[][] }
  | { kind: "quote"; inline: Inline[] };

/** A link's address, kept only when it is https: a page never follows another kind from an issue's words. */
const safe = (href: string): string | null => {
  try {
    const u = new URL(href);
    return u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
};

/** One line's inline marks: `code`, **strong**, and [text](https://...). Anything else stays as written. */
export function inlineOf(text: string): Inline[] {
  const out: Inline[] = [];
  const mark = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let at = 0;
  for (let m = mark.exec(text); m; m = mark.exec(text)) {
    if (m.index > at) out.push({ kind: "text", text: text.slice(at, m.index) });
    if (m[1] !== undefined) out.push({ kind: "code", text: m[1] });
    else if (m[2] !== undefined) out.push({ kind: "strong", text: m[2] });
    else {
      const href = safe(m[4] ?? "");
      out.push(href ? { kind: "link", text: m[3] ?? "", href } : { kind: "text", text: m[0] });
    }
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ kind: "text", text: text.slice(at) });
  return out;
}

/** An issue's markdown, as blocks. Fenced code is kept whole and as written, never read for marks. */
export function issueBlocks(markdown: string): Block[] {
  const lines = markdown.replaceAll("\r\n", "\n").split("\n");
  const blocks: Block[] = [];
  let para: string[] = [];
  const endPara = () => {
    if (para.length) blocks.push({ kind: "paragraph", inline: inlineOf(para.join(" ")) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const fence = /^\s*(```+|~~~+)\s*([\w+-]*)/.exec(line);
    if (fence) {
      endPara();
      const close = fence[1] ?? "```";
      const code: string[] = [];
      for (i++; i < lines.length && !(lines[i] ?? "").trim().startsWith(close); i++) code.push(lines[i] ?? "");
      blocks.push({ kind: "code", lang: fence[2] ?? "", text: code.join("\n") });
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      endPara();
      blocks.push({ kind: "heading", level: heading[1]!.length, inline: inlineOf(heading[2]!.trim()) });
      continue;
    }
    const item = /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/.exec(line);
    if (item) {
      endPara();
      const ordered = item[2] !== undefined;
      const last = blocks.at(-1);
      if (last?.kind === "list" && last.ordered === ordered) last.items.push(inlineOf(item[3] ?? ""));
      else blocks.push({ kind: "list", ordered, items: [inlineOf(item[3] ?? "")] });
      continue;
    }
    const quote = /^\s*>\s?(.*)$/.exec(line);
    if (quote) {
      endPara();
      blocks.push({ kind: "quote", inline: inlineOf(quote[1] ?? "") });
      continue;
    }
    if (line.trim() === "") endPara();
    else para.push(line.trim());
  }
  endPara();
  return blocks;
}

/** Where an issue is on GitHub, from Lines' own name for it, owner/name#12, or null. */
export function issueHref(id: string): { repo: string; number: string; href: string } | null {
  const m = /^([\w.-]+\/[\w.-]+)#(\d+)$/.exec(id);
  return m ? { repo: m[1]!, number: m[2]!, href: `https://github.com/${m[1]}/issues/${m[2]}` } : null;
}

/** A code block longer than this shows its first lines, and the rest by a press. */
export const CODE_FOLD = 12;

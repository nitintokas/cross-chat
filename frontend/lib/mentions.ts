export type Mention = { user_id: string; username: string };

type MessagePart =
  | { kind: "text"; text: string }
  | { kind: "mention"; text: string; userId: string };

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Splits message text into plain parts and tag parts. Only names stored on the message are tags,
 * so a hand-typed `@name` that was not picked stays plain text.
 */
export function splitMessage(text: string, mentions: Mention[]): MessagePart[] {
  if (!text) return [];
  if (mentions.length === 0) return [{ kind: "text", text }];

  const idByName = new Map(mentions.map((m) => [m.username.toLowerCase(), m.user_id]));
  const names = [...idByName.keys()].map(escapeRegExp).join("|");
  const pattern = new RegExp(`(?<![A-Za-z0-9_])@(${names})(?![A-Za-z0-9_])`, "gi");

  const parts: MessagePart[] = [];
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > cursor) parts.push({ kind: "text", text: text.slice(cursor, start) });
    parts.push({ kind: "mention", text: match[0], userId: idByName.get(match[1].toLowerCase())! });
    cursor = start + match[0].length;
  }
  if (cursor < text.length) parts.push({ kind: "text", text: text.slice(cursor) });
  return parts;
}

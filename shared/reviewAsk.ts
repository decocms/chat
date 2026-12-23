// What a task in review asks of its owner (a t<task> wait, src/book.ts epicsChanged), read from the post of the agent
// that put it there: who asks, one line of what it delivered, and the link to check it (Pamela, deco.chat thread
// 3bf05c29, "Pedido de ok"). Browser-safe. The wait's `about` carries it as JSON; a row written before it has none, and
// every client then shows the task title alone. Old clients ignore `about` on a t wait.

/** The `about` of a t wait. Every field can be missing: the agent may not have posted in the thread yet. */
export type ReviewAsk = {
  /** The @name of the agent that put the task in review (messages.agent_name), without the `@`. */
  agent?: string;
  /** One line of what it delivered: the first line of its newest post in the thread, as plain words. */
  summary?: string;
  /** The link to the delivery: a GitHub pull request, else the first web link of its newest posts. */
  url?: string;
  /** The id of that post: "Pedir ajuste" and "Pedir o link" reply to it, so the agent gets the message. */
  msg?: number;
};

const SUMMARY_MAX = 160;
const PR_URL = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/;
const WEB_URL = /https?:\/\/[^\s<>()[\]"'`]+[^\s<>()[\]"'`.,;:!?]/;

/** The first line with words of a post, without Markdown marks, cut at SUMMARY_MAX. */
export function reviewSummary(text: string): string {
  const line =
    text
      .split("\n")
      .map((row) =>
        row
          .replace(/```.*$/, "")
          .replace(/^\s*(#{1,6}\s+|[-*+]\s+|>\s*|\d+[.)]\s+)/, "")
          .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
          .replace(/[*_`~]+/g, "")
          .trim(),
      )
      .find((row) => /\p{L}/u.test(row)) ?? "";
  return line.length > SUMMARY_MAX
    ? `${line.slice(0, SUMMARY_MAX - 1).trimEnd()}…`
    : line;
}

/** The delivery link of a post: its first GitHub pull request, else its first web link, else undefined. */
export function reviewUrl(text: string): string | undefined {
  return PR_URL.exec(text)?.[0] ?? WEB_URL.exec(text)?.[0];
}

/** The ask from the agent's newest posts in the thread (newest first, plain text): the summary of the newest, the
 *  link of the newest that has one. */
export function reviewAskOf(
  posts: readonly { id: number; text: string; agent_name: string | null }[],
): ReviewAsk {
  const newest = posts[0];
  if (!newest) return {};
  // raw-text: the caller (src/book.ts reviewAsks) passes text already through flatText
  const url = posts.map((post) => reviewUrl(post.text)).find(Boolean);
  const summary = reviewSummary(newest.text);
  return {
    ...(newest.agent_name ? { agent: newest.agent_name } : {}),
    ...(summary ? { summary } : {}),
    ...(url ? { url } : {}),
    msg: newest.id,
  };
}

/** The ask in a t wait's `about`, or an empty one (an older row, or a value that is not this JSON). */
export function reviewAsk(about: string | null | undefined): ReviewAsk {
  if (!about) return {};
  try {
    const value: unknown = JSON.parse(about);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const v = value as Record<string, unknown>;
    const text = (key: string) =>
      typeof v[key] === "string" && v[key] ? (v[key] as string) : undefined;
    const url = text("url");
    return {
      ...(text("agent") ? { agent: text("agent") } : {}),
      ...(text("summary") ? { summary: text("summary") } : {}),
      ...(url && /^https?:\/\//.test(url) ? { url } : {}),
      ...(typeof v.msg === "number" ? { msg: v.msg } : {}),
    };
  } catch {
    return {};
  }
}

/** The agent's name as the card shows it: "claude" → "Claude". */
export const reviewAgentName = (agent: string) =>
  agent.charAt(0).toUpperCase() + agent.slice(1);

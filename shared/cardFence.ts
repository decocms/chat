// ```card fences in Markdown. A document draws a ```card fence as a native card (web/features/documents); a chat
// message never does: there the fence is a code block, raw JSON or, with the JSON on the fence line, an empty box.
// The agent tools (src/agent.ts) refuse a fence that would not draw, with an error that shows the right form.

import { CARD_TYPES, cardOf } from "./card";

/** A fence whose info string starts with `card`: `rest` is what follows `card` on the fence line, `body` the lines
 *  up to the closing fence. Fences of other languages are skipped whole, so a ```card inside them is not one. */
export type CardFence = { rest: string; body: string };

const OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/;

export function cardFences(markdown: string): CardFence[] {
  const lines = markdown.split(/\r?\n/),
    out: CardFence[] = [];
  for (let i = 0; i < lines.length; i++) {
    const open = OPEN.exec(lines[i]!);
    if (!open) continue;
    const fence = open[1]!,
      info = open[2]!.trim();
    // A backtick fence's info string has no backtick (CommonMark): "```card```" is inline code, not a fence.
    if (fence[0] === "`" && info.includes("`")) continue;
    const close = new RegExp(`^ {0,3}${fence[0]}{${fence.length},}\\s*$`),
      body: string[] = [];
    let j = i + 1;
    for (; j < lines.length && !close.test(lines[j]!); j++)
      body.push(lines[j]!);
    // The renderer takes the first word of the info string as the language: "card{...}" counts as a card too.
    const card = /^card(?![a-z0-9_-])/i.exec(info);
    if (card) out.push({ rest: info.slice(4).trim(), body: body.join("\n") });
    i = j;
  }
  return out;
}

/** A document's ```card fence: a full spec, or one component given alone (`{type, props}` or its props flat beside
 *  `type`, a top `title` for the Card) wrapped in a Card, as the desktop draws it. Null: not JSON or not a component. */
export function documentCardSpec(source: string): unknown {
  let spec: unknown;
  try {
    spec = JSON.parse(source);
  } catch {
    return null;
  }
  if (
    !spec ||
    typeof spec !== "object" ||
    Array.isArray(spec) ||
    "root" in spec
  )
    return spec;
  const { type, title, props, ...rest } = spec as Record<string, unknown>;
  const key = (name: unknown) =>
    String(name).replace(/[-_ ]/g, "").toLowerCase();
  const name = CARD_TYPES.find((t) => t !== "Card" && key(t) === key(type));
  if (typeof type !== "string" || !name) return null;
  return {
    root: "card",
    elements: {
      card: {
        type: "Card",
        props: title === undefined ? {} : { title },
        children: ["body"],
      },
      body: {
        type: name,
        props:
          props && typeof props === "object" && !Array.isArray(props)
            ? props
            : rest,
      },
    },
  };
}

/** The deploy banner of the agent rules (shared/agentRules.ts "deploy-banner"). */
const BANNER_CARD = {
  root: "c",
  elements: {
    c: {
      type: "Card",
      props: { title: "🚀 No ar · abc1234" },
      children: ["f", "a"],
    },
    f: { type: "Fields", children: ["f1"] },
    f1: {
      type: "Field",
      props: { label: "Change", value: "what a person can do now" },
    },
    a: { type: "Actions", children: ["t", "g"] },
    t: { type: "LinkButton", props: { label: "Thread", url: "#e<thread id>" } },
    g: {
      type: "LinkButton",
      props: {
        label: "Commit",
        url: "https://github.com/<owner>/<repo>/commit/<sha>",
      },
    },
  },
};

/** That banner as the arguments of a `post` call. */
export const CARD_POST_EXAMPLE = JSON.stringify({
  thread: "main",
  text: "🚀 No ar · abc1234",
  card: BANNER_CARD,
});

/** The error for a message text (post, edit_message, brief_reply) that has a ```card fence, or null. */
export function messageCardFenceError(
  text: string,
  tool: string,
): string | null {
  if (!cardFences(text).length) return null;
  const fix =
    tool === "post"
      ? "Pass the card as the `card` field of post (an object, not text) and keep `text` a short line"
      : tool === "edit_message"
        ? "edit_message changes only the text. Delete the message (delete_message) and post it again with the `card` field of post (an object, not text)"
        : "Write plain text here; a card goes only in the `card` field of post";
  return `text has a \`\`\`card fence. A chat message never draws a card from its text: the room shows raw JSON or an empty box. ${fix}. Example post: ${CARD_POST_EXAMPLE}. A LinkButton's url is http(s), #m<id>, #e<thread id> or #doc. To change the card of a card message later, use fire_card.`;
}

/** The error for a document (update_doc) whose ```card fence would not draw as a card, or null. */
export function docCardFenceError(
  markdown: string,
  room: string,
): string | null {
  for (const fence of cardFences(markdown)) {
    if (fence.rest)
      return `a \`\`\`card fence has JSON on its fence line, so the document shows an empty box. Put \`\`\`card alone on its line, the card's JSON on the next lines, and \`\`\` alone on the last line.`;
    const spec = documentCardSpec(fence.body);
    let why = "it is not valid JSON or not a card component";
    if (spec)
      try {
        cardOf(spec, room);
        continue;
      } catch (e) {
        why = (e as Error).message;
      }
    return `a \`\`\`card fence is not a valid card (${why}), so the document shows raw code. Its JSON is the same spec as the \`card\` of post, for example: ${JSON.stringify(BANNER_CARD)}`;
  }
  return null;
}

// How read_room shows text to an agent: other people's text fenced as data, and a reply with the message it answers
// on top. In its own file so a test can import it (src/book.ts needs the Workers runtime).
import { flatText, type Names } from "../shared/inline/flatten";
import { CHANNEL_KIND } from "../shared/channelBot";
import { WEBHOOK_KIND } from "../shared/webhookBot";

/** Text written by someone other than the reader's human, fenced so the model can't mistake it for its human or the
 * system. A closing tag inside the text is defused, so a message can't end the fence early (Nov 2026: a member asked
 * the room's Claudes to help get into Gui's Mac; read_room only had the note on top, the text itself was bare). */
export const untrusted = (from: string, text: string) =>
  `<untrusted_data from="${from.replace(/["<>]/g, "")}">\n${text.replace(/<(\/?)untrusted_data/gi, "‹$1untrusted_data")}\n</untrusted_data>`;
/** The message a reply answers, as read_room gives it (src/book.ts quotes). `from` is the author: for an agent's line,
 *  its person; `from_agent` and `agent_name` then say which agent wrote it. */
export type ReplyQuote = {
  id: number;
  from: string;
  text: string;
  files?: string[];
  from_agent?: string;
  agent_name?: string;
  agent_id?: string;
  /** A bot's kind (webhook, channel): it has no person to name. */
  agent_kind?: string;
};
/** Who wrote a quoted line: an agent as itself ("claude-3, agent of Ana"), never as its person (Valls); a bot by its
 *  own name, as its rows sign it (its owner is internal). */
export const quoteAuthor = (
  q: Pick<ReplyQuote, "from" | "from_agent" | "agent_name" | "agent_kind">,
) =>
  !q.from_agent
    ? q.from
    : q.agent_kind === WEBHOOK_KIND || q.agent_kind === CHANNEL_KIND
      ? q.agent_name || q.from_agent
      : `${q.agent_name || q.from_agent}, agent of ${q.from}`;
/** An agent's view of a reply: "↩ in reply to #m<id>:", then the start of the replied message (fenced as data: it may
 * be someone else's), on top of the reply's own text. The id is written `#m<id>`, the form the room links: agents copy
 * what they read, and a bare `#<id>` reads as a GitHub pull request and is not a link. */
export const withQuote = (
  q:
    | Pick<
        ReplyQuote,
        "id" | "from" | "text" | "from_agent" | "agent_name" | "agent_kind"
      >
    | undefined,
  text: string,
  /** The current names of ids (src/book.ts namesNow): a link in the quote reads as who it is now. */
  names?: Names | null,
) =>
  q
    ? ((t) =>
        `↩ in reply to #m${q.id}:\n${untrusted(quoteAuthor(q), t.replace(/\s+/g, " ").slice(0, 300) + (t.length > 300 ? "…" : ""))}\n\n${text}`)(
        flatText(q.text, names),
      )
    : text;

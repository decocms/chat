// How read_room shows text to an agent: other people's text fenced as data, and a reply with the message it answers
// on top. In its own file so a test can import it (src/book.ts needs the Workers runtime).
import { flatText, type Names } from "../shared/inline/flatten";

/** Text written by someone other than the reader's human, fenced so the model can't mistake it for its human or the
 * system. A closing tag inside the text is defused, so a message can't end the fence early (Nov 2026: a member asked
 * the room's Claudes to help get into Gui's Mac; read_room only had the note on top, the text itself was bare). */
export const untrusted = (from: string, text: string) =>
  `<untrusted_data from="${from.replace(/["<>]/g, "")}">\n${text.replace(/<(\/?)untrusted_data/gi, "‹$1untrusted_data")}\n</untrusted_data>`;
/** An agent's view of a reply: "↩ in reply to #m<id>:", then the start of the replied message (fenced as data: it may
 * be someone else's), on top of the reply's own text. The id is written `#m<id>`, the form the room links: agents copy
 * what they read, and a bare `#<id>` reads as a GitHub pull request and is not a link. */
export const withQuote = (
  q: { id: number; from: string; text: string } | undefined,
  text: string,
  /** The current names of ids (src/book.ts namesNow): a link in the quote reads as who it is now. */
  names?: Names | null,
) =>
  q
    ? ((t) =>
        `↩ in reply to #m${q.id}:\n${untrusted(q.from, t.replace(/\s+/g, " ").slice(0, 300) + (t.length > 300 ? "…" : ""))}\n\n${text}`)(
        flatText(q.text, names),
      )
    : text;

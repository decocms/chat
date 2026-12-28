import { providerCost } from "./providerMetadata";
// A new room in one step: the person says what it is and with whom. One cheap model call (MODEL_ROUTE, reasoning
// off) turns that into a short title and the people it names; names are matched against the person's connections and the people in their rooms here
// (never by the model), emails are taken as written. Then: the room, its first message and the invites. No agent is
// on in it until the person turns one on (src/delivery.ts).
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { generateText, Output } from "ai";
import { z } from "zod";
import type { Env } from "./index";
import { bookStub, createBook, inviteMember } from "./rooms";
import { MUTUAL } from "../shared/dm";
import type { Lang } from "./lang";

/** The words that start a request for a room ("nova sala: ...", or the old name of a room). */
const START_WORDS = new RegExp(`^(?:nova sala)\\s*[-–:]?\\s*`, "i");

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** A short title that never ends mid-word: at most `max` chars, cut at the last whole word. */
export function shortTitle(s: string, max = 40) {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max + 1);
  return (cut.slice(0, cut.lastIndexOf(" ")) || t.slice(0, max)).replace(/[\s,.;:–—-]+$/, "");
}

/** A name or email from the text → one friend's email, if exactly one matches (first name, full name or email). */
export function matchFriend(who: string, friends: { email: string; name: string | null }[]) {
  const w = fold(who).replace(/^@/, "");
  if (EMAIL.test(w)) return w;
  const hits = friends.filter((f) => {
    const n = fold(f.name ?? ""), local = f.email.split("@")[0].toLowerCase();
    return n === w || n.split(" ")[0] === w || local === w || local.split(/[._-]/)[0] === w;
  });
  return hits.length === 1 ? hits[0].email : null;
}

export async function startRoom(env: Env, ctx: { waitUntil(p: Promise<unknown>): void }, origin: string, email: string, text: string, lang: Lang, orgId?: string, priv?: boolean) {
  // A "Sala privada" (shared/privateRoom.ts): no model reads its text, and nobody it names is invited (only the
  // owner's invite, confirmed in the app, lets a person in). Its title is the text's start.
  if (priv) {
    const id = await createBook(env, email, shortTitle(text.replace(START_WORDS, "")) || undefined, orgId, true);
    await bookStub(env, id).humanPost(id, email, text, "main");
    return { id, invited: [] as string[], unknown: [] as string[], cost: 0 };
  }
  let title = "", people: string[] = [], cost = 0;
  try {
    const { output, usage } = await generateText({
      model: createOpenRouter({ apiKey: env.OPENROUTER_API_KEY })(env.MODEL_ROUTE, { reasoning: { enabled: false, effort: "none" } }),
      temperature: 0,
      output: Output.object({
        schema: z.object({
          title: z.string().describe("2 to 5 words, at most 40 characters, in the message's language; the subject, not a sentence"),
          people: z.array(z.string()).max(10).describe("people the author wants in the room, as written (first name or email); never the author"),
        }),
      }),
      prompt: `Someone is creating a shared room for a project and described it below. Give the room a short title and list the people they want in it with them ("eu e a Alexia" → ["Alexia"]; pets, companies and places are not people).\n\n"""\n${text.slice(0, 2000)}\n"""`,
    });
    title = output.title;
    people = output.people;
    cost = providerCost(usage);
  } catch {
    // Model down: the room still opens, titled from the text.
  }
  // Who a name can mean: your connections and the people you share a room with.
  const friends = (
    await env.DB.prepare(
      `SELECT e AS email, u.name FROM (SELECT f.b AS e FROM friends f WHERE f.a = ?1 AND ${MUTUAL}
         UNION SELECT y.email FROM members x JOIN members y ON y.book_id = x.book_id AND y.email != x.email JOIN books k ON k.id = x.book_id AND k.dm IS NULL WHERE x.email = ?1)
       LEFT JOIN users u ON u.email = e`,
    ).bind(email).all<{ email: string; name: string | null }>()
  ).results;
  const invited: string[] = [], unknown: string[] = [];
  for (const p of people) {
    const who = matchFriend(p, friends);
    if (who && who !== email && !invited.includes(who)) invited.push(who);
    else if (!who) unknown.push(p.slice(0, 60));
  }
  const id = await createBook(env, email, shortTitle(title || text.replace(START_WORDS, "")) || undefined, orgId);
  // No agent is on here yet (src/delivery.ts): your human turns one on in the room's agents list.
  await bookStub(env, id).humanPost(id, email, text, "main");
  for (const who of invited.slice(0, 5)) await inviteMember(env, ctx, origin, email, id, who, lang);
  return { id, invited, unknown, cost };
}

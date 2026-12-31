// "Mandar feedback" in the guide menu (Pamela, deco.chat b1e9be13fb69 thread b4b2017f, option A): each send opens a
// thread in the team's Feedback room (FEEDBACK_ROOM, else the product room ISSUES_ROOM, where the agents'
// report_issue goes too), and the person gets their own copy in their Inbox's chat. The thread's status is the
// follow-up; who sent it is kept on the thread (Book.feedbackThread) for the answer back.
import type { Env } from "./index";
import { isFeedbackFileType, type FeedbackBody } from "../shared/schemas";
import { isTestEmail } from "../shared/testPeople";
import { bookStub, storeFile } from "./rooms";
import { feedbackCard } from "./reportCard";
import { inboxRoomOf } from "./smartInbox";
import { track } from "./track";

const KINDS = {
  problem: { pt: "Problema", en: "Problem", icon: "🐞" },
  idea: { pt: "Ideia", en: "Idea", icon: "💡" },
  praise: { pt: "Elogio", en: "Praise", icon: "💚" },
} as const;

/** The room the sends go to, or null when there is none (the route answers 503). */
export const feedbackRoom = (env: Pick<Env, "FEEDBACK_ROOM" | "ISSUES_ROOM">) =>
  env.FEEDBACK_ROOM || env.ISSUES_ROOM || null;

/** One line of plain text: no control characters, no markup that would turn into a mention or a link. */
const plain = (s: string) =>
  s
    .replace(/\p{Cc}/gu, " ")
    .replace(/[<>\[\]`*_@]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** The text as a quote: every line starts with "> ", so it reads as what the person wrote, not as the room's own. */
const quote = (s: string) =>
  s
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .trim()
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");

/** The thread's title: the kind and the start of the text. */
export function feedbackTitle(b: Pick<FeedbackBody, "kind" | "text">) {
  const input = b.text; // raw-text: the person's input from the dialog, not a stored message
  const start = plain(input).slice(0, 80);
  return `${KINDS[b.kind].pt}: ${start || "sem texto"}`;
}

/** The thread's first message, a card: kind and who, the text, then where it came from. */
export function feedbackMessage(room: string, b: FeedbackBody, email: string) {
  return feedbackCard(room, {
    title: `${KINDS[b.kind].icon} ${KINDS[b.kind].pt}`,
    who: email,
    // raw-text: the person's input from the dialog, not a stored message
    text: b.text
      .replace(/\r\n?/g, "\n")
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
      .trim(),
    system: plain(b.system || b.via || ""), // the system line already says web or app
    version: plain(b.version ?? ""),
    page: plain(b.page ?? ""),
  });
}

/** The person's own copy in their Inbox's chat: a thank you. It promises no answer, since nothing in the app sends one
 *  (Pamela, thread b4b2017f). */
export function noticeText(
  b: Pick<FeedbackBody, "kind" | "text" | "files">,
  en: boolean,
) {
  const kind = en
    ? KINDS[b.kind].en.toLowerCase()
    : KINDS[b.kind].pt.toLowerCase();
  const said = quote(b.text); // raw-text: the person's input from the dialog, not a stored message
  const n = b.files?.length ?? 0;
  const attached = n
    ? en
      ? `\n\n📎 ${n} ${n === 1 ? "attachment" : "attachments"}`
      : `\n\n📎 ${n} ${n === 1 ? "anexo" : "anexos"}`
    : "";
  return en
    ? `We got your feedback (${kind}). Thank you! It's with the deco.chat team.\n\n${said}${attached}`
    : `Recebemos seu feedback (${kind}). Valeu! Já está com a equipe do deco.chat.\n\n${said}${attached}`;
}

export async function sendFeedback(
  env: Env,
  ctx: Pick<ExecutionContext, "waitUntil">,
  email: string,
  b: FeedbackBody,
): Promise<
  | { ok: true; inbox?: string }
  | { ok: false; status: 400 | 429 | 503; error: string }
> {
  const room = feedbackRoom(env);
  if (!room) return { ok: false, status: 503, error: "feedback is off" };
  const key = b.client_id ?? crypto.randomUUID().replace(/-/g, "");
  // Test people's sends stay out of the team's room (local dev, with DEV_EMAIL, keeps them so it can be tried).
  const posted =
    isTestEmail(email) && !env.DEV_EMAIL
      ? ({ ok: true, thread: "" } as const)
      : await bookStub(env, room).feedbackThread(room, {
          email,
          key,
          title: feedbackTitle(b),
          ...feedbackMessage(room, b, email),
          files: b.files,
        });
  if (!posted.ok)
    return {
      ok: false,
      status: "limited" in posted && posted.limited ? 429 : 400,
      error: posted.error,
    };
  let inbox: string | undefined;
  try {
    inbox = await inboxRoomOf(env, email);
    const lang = (
      await env.DB.prepare(`SELECT lang FROM users WHERE email = ?`)
        .bind(email)
        .first<{ lang: string | null }>()
    )?.lang;
    await bookStub(env, inbox).inboxNotice(
      inbox,
      email,
      `fb-${key}`.slice(0, 64),
      noticeText(b, lang === "en"), // raw-text: the input to store, not a stored message
      [],
    );
  } catch {
    // The thread is in; the copy in the chat is a courtesy.
  }
  ctx.waitUntil(
    track(env, "feedback_sent", {
      user: email,
      dims: {
        kind: b.kind,
        via: b.via,
        repeat: "repeat" in posted && posted.repeat ? 1 : undefined,
      },
    }),
  );
  return { ok: true, inbox };
}

/** A print or a video for a feedback send, before the send (POST /api/feedback/files): it goes into the Feedback room,
 *  whose member the person need not be, and the send names it. Only images and videos; the room's size limit. */
export async function storeFeedbackFile(
  env: Env,
  email: string,
  type: string,
  body: ArrayBuffer,
  name: string,
  en: boolean,
): Promise<
  | { ok: true; id: string }
  | { ok: false; status: 400 | 415 | 503; error: string }
> {
  const room = feedbackRoom(env);
  if (!room) return { ok: false, status: 503, error: "feedback is off" };
  if (!isFeedbackFileType(type))
    return {
      ok: false,
      status: 415,
      error: en ? "Only prints and videos." : "Só prints e vídeos.",
    };
  try {
    const meta = await storeFile(
      env,
      room,
      email,
      type,
      body,
      name,
      undefined,
      en,
    );
    return { ok: true, id: meta.id };
  } catch (e) {
    return {
      ok: false,
      status: 400,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

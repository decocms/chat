import { broadcastWaitLabel } from "../broadcasts/model";
import type { InboxResult, MeResult } from "../../../shared/schemas";
import { threadWait, type ThreadWait } from "../../../shared/threadWait";
import type { Wait } from "../../app/types";
import { choicesOf, type Choices } from "../chat-interactive/eligibility";
import { mentionTags } from "../../../shared/refs";
import { flatText } from "../../../shared/inline/flatten";
import { fold, roomLabel, type RoomSummary } from "../home/model";
import type { CopyVars } from "./copy";
import { roomInboxModel, type RoomInboxMessage } from "./roomInboxModel";

type InboxTask = InboxResult["tasks"][number];

/**
 * The old Inbox's tabs (For you, Mentions, Tasks) read from GET /api/inbox. The
 * web no longer draws them (its Inbox is the threads that are for you,
 * threadInbox.ts). Kept, pure, as the reference reading of /api/inbox for the
 * native apps (chat-desktop's bench/inbox-ref.ts imports it) until they move to
 * /api/inbox/threads; then this file and /api/inbox go.
 * "Pra você": everything that needs you, newest first (asks and @mentions,
 * your tasks in review, your Claude's questions, answers to what you sent
 * from the ask box, your threads ready to close). "Menções": every @ of you.
 * "Tarefas": your open threads and tasks.
 */
export type HomeInboxTab = "foryou" | "mentions" | "tasks";
export type HomeInboxKind =
  | "ask"
  | "mention"
  | "claude"
  | "review"
  | "reply"
  | "room"
  | "task"
  | "thread";
export type HomeInboxCard = {
  key: string;
  kind: HomeInboxKind;
  book: string;
  room: string;
  thread: string;
  where: string;
  author: string;
  authorName: string | null;
  text: string;
  /** reply: what you asked from the Home's box. */
  about: string;
  ts: number;
  wait?: Wait;
  message?: RoomInboxMessage;
  task?: InboxTask;
  summary?: RoomSummary;
  news?: number;
  /** claude: the question's buttons (a<msg> waits carry them in `about`). */
  choices?: Choices | null;
  /** thread: an open thread you own (e<epic>): its state and how far its tasks went. */
  open?: ThreadWait;
  /** A thread's messages as one card: how many (roomInboxModel); with `folded`, every item of the thread. */
  count?: number;
  /** Pra você: the thread's other items under this one (its tasks in review, the thread ready to close). ✓ on the
   *  row clears them too (homeInboxThreadRows). */
  folded?: HomeInboxCard[];
};
/** The tabs in order; the labels are the application copy's keys. */
export const HOME_INBOX_TABS: readonly { id: HomeInboxTab; label: string }[] = [
  { id: "foryou", label: "Pra você" },
  { id: "mentions", label: "Menções" },
  { id: "tasks", label: "Tarefas" },
];
/** Your first name and your email's handle, folded: what an @ of you looks like. */
export const homeInboxHandles = (me: MeResult | null) =>
  [me?.name?.split(" ")[0] ?? "", me?.email.split("@")[0] ?? ""]
    .map(fold)
    .filter(Boolean);

export function homeInboxLists({
  data,
  hidden: hiddenKeys,
  me,
  lang,
  t,
}: {
  data: InboxResult;
  /** Resolved in the app, not yet sent (the Undo window): `${book_id}/${ref}`. */
  hidden: readonly string[];
  me: MeResult | null;
  lang: "pt" | "en";
  t: (pt: string, vars?: CopyVars) => string;
}): Record<HomeInboxTab, HomeInboxCard[]> {
  // The model leaves out what you resolved (waits, held @mentions); an open task leaves by its own key below.
  const model = roomInboxModel(data, "", true, hiddenKeys);
  const hidden = new Set(hiddenKeys);
  const visible = (wait?: Wait) =>
    !wait || !hidden.has(`${wait.book_id}/${wait.ref}`);
  const summaries = new Map((me?.books ?? []).map((room) => [room.id, room]));
  const roomName = (book: string, room: string) =>
    roomLabel(me, book, room, lang);
  const fromMessage = (message: RoomInboxMessage): HomeInboxCard => ({
    key: message.key,
    kind: message.kind,
    book: message.book,
    room: roomName(message.book, message.room),
    thread: message.thread,
    where: message.topic || "",
    author: message.author,
    authorName: message.authorName,
    // A broadcast's wait text is machine-readable (mode|due): who sent it and when it is due, in words.
    text:
      (message.wait && broadcastWaitLabel(message.wait, t, lang)) ||
      message.text,
    about: message.kind === "reply" ? (message.wait?.about ?? "") : "",
    ts: message.ts,
    wait: message.wait,
    message,
    summary: summaries.get(message.book),
    count: message.count,
    choices:
      message.kind === "claude" && message.wait?.ref.startsWith("a")
        ? choicesOf(message.wait.about)
        : null,
  });
  const newest = (left: HomeInboxCard, right: HomeInboxCard) =>
    right.ts - left.ts;
  // Your open threads (e<epic>): all of them in Tarefas; in Pra você only the ones ready to close or that chat
  // called you about, so many open threads don't bury the asks.
  const threads = model.threads
    .filter(visible)
    .flatMap((wait): HomeInboxCard[] => {
      const open = threadWait(wait);
      return open
        ? [
            {
              key: `e:${wait.book_id}:${wait.ref}`,
              kind: "thread",
              book: wait.book_id,
              room: roomName(wait.book_id, wait.room),
              thread: wait.thread,
              where: open.total
                ? t("{done}/{total} tarefas", {
                    done: open.done,
                    total: open.total,
                  })
                : t("Sem tarefas"),
              author: wait.author,
              authorName: null,
              text: wait.topic || "",
              about: "",
              ts: wait.ts,
              wait,
              summary: summaries.get(wait.book_id),
              open,
            },
          ]
        : [];
    });
  // Pra você: asks and mentions, answers to your Home requests, your Claude's
  // questions and your tasks in review, in one feed.
  const feed = [
    ...model.messages.map(fromMessage),
    ...model.oks.filter(visible).map((wait): HomeInboxCard => ({
      key: `w:${wait.book_id}:${wait.ref}`,
      kind: "review",
      book: wait.book_id,
      room: roomName(wait.book_id, wait.room),
      thread: wait.thread,
      where: wait.topic || "",
      author: wait.author,
      authorName: wait.author_name,
      text: wait.text,
      about: "",
      ts: wait.ts,
      wait,
      summary: summaries.get(wait.book_id),
    })),
    ...threads.filter((card) => card.open?.ready || card.open?.stale),
  ].sort(newest);
  const foryou = homeInboxThreadRows(feed);
  // Menções: the held @mentions, and asks whose text @s you by name.
  const handles = homeInboxHandles(me);
  // Only a real @tag of yours (the mention grammar: not inside a word, an email or code), read flat so a mention link
  // counts by its name; never any @word.
  const atsMe = (text: string) =>
    mentionTags(flatText(text)).some((tag) => handles.includes(fold(tag)));
  const mentions = feed.filter(
    (card) =>
      card.kind === "mention" || (card.kind === "ask" && atsMe(card.text)),
  );
  // Tarefas: your open threads, then your open tasks (the ones in review are in Pra você).
  const tasks = [
    ...threads,
    ...model.groups.flatMap((group) =>
      group.tasks
        .filter((task) => !hidden.has(`${task.book_id}/t${task.task_id}`))
        .map((task): HomeInboxCard => ({
          key: `t:${task.book_id}:${task.task_id}`,
          kind: "task",
          book: task.book_id,
          room: roomName(task.book_id, task.room),
          thread: task.epic_id,
          where: group.epic || "",
          author: "",
          authorName: null,
          text: task.title,
          about: "",
          ts: 0,
          task,
          summary: summaries.get(task.book_id),
        })),
    ),
  ];
  return { foryou, mentions, tasks };
}

/** Which item of a thread leads its row: what was said (asks, mentions, answers), then your tasks in review, then the
 *  thread itself (ready to close, or called about). */
const LEAD: Partial<Record<HomeInboxKind, number>> = {
  ask: 0,
  mention: 0,
  reply: 0,
  review: 1,
  thread: 2,
};
/**
 * Pra você, one row per thread (Valls, 2/12: too many items from the same thread). The messages of a thread were already one
 * row (roomInboxModel), but each task in review and the thread ready to close were rows of their own, so a thread an
 * agent finished showed its report, one row per task and the thread. Now they are one row: the lead item (LEAD), the
 * count of everything, the rest in `folded`. Your Claude's questions (a/b) stay apart: each one is answered by its own
 * buttons, now.
 */
export function homeInboxThreadRows(
  feed: readonly HomeInboxCard[],
): HomeInboxCard[] {
  const groups = new Map<string, HomeInboxCard[]>();
  const order: (HomeInboxCard | HomeInboxCard[])[] = [];
  for (const card of feed) {
    if (LEAD[card.kind] === undefined) {
      order.push(card);
      continue;
    }
    const key = `${card.book}/${card.thread || "main"}`;
    const group = groups.get(key);
    if (group) group.push(card);
    else {
      const fresh = [card];
      groups.set(key, fresh);
      order.push(fresh);
    }
  }
  return order.map((entry) => {
    if (!Array.isArray(entry)) return entry;
    if (entry.length === 1) return entry[0]!;
    // Stable order: the feed is newest first, so the lead is the newest of the best kind.
    const [lead, ...rest] = [...entry].sort(
      (left, right) => (LEAD[left.kind] ?? 0) - (LEAD[right.kind] ?? 0),
    );
    return {
      ...lead!,
      key: `th:${lead!.book}:${lead!.thread || "main"}`,
      // The row sits where the thread's newest item is.
      ts: Math.max(...entry.map((card) => card.ts)),
      count: entry.reduce((sum, card) => sum + (card.count ?? 1), 0),
      folded: rest,
    };
  });
}
/** What a ✓ on Pra você's rows clears: their waits (asks, answers, tasks in review) and held @mentions, the folded
 *  items' too. An open thread is not cleared by ✓ (it is closed by Concluir). */
export function homeInboxCleared(cards: readonly HomeInboxCard[]) {
  const all = cards.flatMap((card) => [card, ...(card.folded ?? [])]);
  const clears = (card: HomeInboxCard) =>
    card.kind !== "room" && card.kind !== "task" && card.kind !== "thread";
  return {
    waits: all.flatMap((card) =>
      clears(card)
        ? (card.message?.waits ?? (card.wait ? [card.wait] : []))
        : [],
    ),
    mentions: all.flatMap((card) => card.message?.mentions ?? []),
  };
}

/** Your own Claude: a/b waits, and an answer posted by your agent (its author is you). */
export const homeInboxYourClaude = (card: HomeInboxCard, me: MeResult | null) =>
  card.kind === "claude" ||
  (card.kind === "reply" && card.author === me?.email);
/** Who the item is from, as its row names them. */
export const homeInboxWho = (
  card: HomeInboxCard,
  me: MeResult | null,
  t: (pt: string, vars?: CopyVars) => string,
) =>
  homeInboxYourClaude(card, me)
    ? t("Seu Claude")
    : card.kind === "review"
      ? t("Sua tarefa")
      : card.author === "ai"
        ? "chat"
        : card.authorName ||
          (me?.email === card.author
            ? me.name
            : me?.friends.find((friend) => friend.email === card.author)
                ?.name) ||
          card.author.split("@")[0] ||
          "";
/** Your Claude's wait without its opener ("⏸ Seu Claude pede permissão: …"): the row's name says who. */
export const homeInboxSaid = (card: HomeInboxCard) =>
  card.kind === "claude"
    ? card.text
        .replace(
          /^(⏸|❓) (Seu Claude|Seu agent|Your agent)( (pede permissão|quer seguir com este plano|precisa de você na tela dele|needs you on its screen|espera você no terminal|is waiting for you in the terminal):| pergunta( · \*\*[^*\n]*\*\*)?:?)\s*/,
          "",
        )
        .trim() || card.text
    : card.text;

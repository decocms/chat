import type { CommandOutcome, RoomCommand } from "../../../shared/commands";
import type { Message, Room } from "../../../shared/room";
import type { ChatBridge } from "../../app/chatTypes";
import {
  saveBriefLocal,
  type InboxBriefPort,
  type Receipt,
} from "../../features/smart-inbox/brief";
import type {
  TriageRoom,
  TriageRoomPort,
} from "../../features/smart-inbox/triageReply";
import { createCell } from "../../lib/cell.svelte";
import type { galleryPage } from "./fixture";
import {
  BIA,
  line,
  ME,
  triageBrief,
  triagePeeks,
  triageThreads,
} from "./triageData";

/** The summary of the day and the port that answers its triage at once, as the page's URL asks. */
export function triagePage({
  params,
  language,
  t,
}: ReturnType<typeof galleryPage>) {
  const now = Date.now(),
    min = 60_000;
  // The gallery starts clean: the app keeps what you did today on this device (brief.ts saveBriefLocal).
  localStorage.removeItem("vb.smartBrief");
  const brief = createCell(triageBrief(now, params.get("dismissed") === "1"));
  const threads = triageThreads(now),
    peeks = triagePeeks(now);
  /** ?arrive=1: the summary built again (POST /api/smart-inbox/brief) after your first action: the triage asks once
   *  as it opens, then after each action. */
  let refreshes = 0;
  function arriveBatch() {
    if (++refreshes !== 1) return;
    const old = brief.peek();
    brief.set({
      ...old,
      at: Date.now(),
      needs: old.needs.map((n) =>
        n.key === "r2/t7" ? { ...n, refs: [...n.refs, "m92"] } : n,
      ),
      done: old.done.map((d) =>
        d.key === "r2/t3" ? { ...d, since: Date.now() } : d,
      ),
      sweep: old.sweep?.filter((s) => s.key !== "r2/t7"),
    });
  }
  function arrive() {
    if (params.get("arrive") === "batch") return arriveBatch();
    if (params.get("arrive") !== "1" || ++refreshes !== 2) return;
    const old = brief.peek();
    const [first, ...rest] = old.needs;
    brief.set({
      ...old,
      at: Date.now(),
      needs: [
        ...(first
          ? [
              {
                ...first,
                refs: [...first.refs, "m90"],
                who: "Bia Souza",
                line: "Fechei com o time: Pix primeiro. Pode confirmar?",
              },
            ]
          : []),
        ...rest,
        {
          key: "r2/t14",
          book: "r2",
          room: "Loja",
          thread: "t14",
          title: "Cupom de Natal expirou antes",
          since: Date.now() - 2 * min,
          verb: "reply",
          who: "Caio Reis",
          line: "O cupom parou ontem às 18h. Estendo até domingo?",
          refs: ["m91"],
        },
      ],
      total: { ...old.total, needs: old.total.needs + 1 },
    });
  }
  const EMPTY = {
    summary: null,
    summary_ts: null,
    last_ts: now,
    stale: true,
    prs: [],
    files: [],
  };
  const today = new Date();
  const message = {
    id: 1,
    ts: new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      8,
    ).getTime(),
    author: "ai",
    text: "",
  } as unknown as Message;
  const ok = () => Promise.resolve(true);
  // E, S and M (and the reopen before another action): ?save=wait never answers (the item waits, no stamp),
  // ?save=fail refuses ("Não deu para salvar."); by default the server says yes at once.
  const save = params.get("save");
  const saved = () =>
    save === "wait"
      ? new Promise<boolean>(() => {})
      : Promise.resolve(save !== "fail");
  const port: InboxBriefPort &
    TriageRoomPort & { icon(book: string): string | null } = {
    icon: () => null,
    open: () => {},
    done: saved,
    reopen: () =>
      params.get("undo") === "fail" ? Promise.resolve(false) : saved(),
    snooze: (_row, _until, undo) =>
      undo && params.get("undo") === "fail" ? Promise.resolve(false) : saved(),
    keep: saved,
    dismiss: saved,
    undismiss: () => Promise.resolve(params.get("undo") !== "fail"),
    refresh: () => {
      arrive();
      return Promise.resolve();
    },
    remind: ok,
    // What POST /api/smart-inbox/triage answers (Book.triagePeek), test data; ?peek=0 shows the triage without it.
    peek: (rows) =>
      Promise.resolve(
        params.get("peek") === "0"
          ? null
          : rows.map((r) => ({
              book_id: r.book,
              thread: r.thread,
              ...(peeks[`${r.book}/${r.thread}`] ?? EMPTY),
            })),
      ),
    thread: (r) => {
      const got = threads[`${r.book}/${r.thread}`];
      return Promise.resolve(
        params.get("peek") === "0" || !got
          ? null
          : {
              ...got,
              messages: [...got.messages, ...(posted[r.thread] ?? [])],
            },
      );
    },
    // The reply's composer (triageReply.ts): the item's room as GET /api/books/:id/room reads it, its members for the @
    // list. ?reply=wait holds each reply's answer until `window.__triageReply()` answers yes; ?reply=fail refuses it.
    // ?reply=retry refuses the first and holds the next. `window.__triageSends` has the client_id of each request.
    room: (r) => Promise.resolve(roomFor(r.book)),
  };
  const ROOM_TITLES: Record<string, string> = {
    r1: "Produto",
    r2: "Loja",
    r3: "Time",
  };
  const CAIO = "caio@example.test";
  const roomFor = (book: string): TriageRoom => {
    const room = {
      id: book,
      me: ME,
      book: { title: ROOM_TITLES[book] ?? book, owner: ME },
      messages: [],
      epics: [
        ...brief.peek().needs,
        ...brief.peek().done,
        ...brief.peek().stuck,
      ].map((row) => ({
        id: row.thread,
        title: row.title,
        tasks: [],
      })),
      members: [ME, BIA, CAIO],
      online: [],
      suggestions: [],
      typing: {},
      names: { [ME]: "Ana Lima", [BIA]: "Bia Souza", [CAIO]: "Caio Reis" },
      handles: { [ME]: "ana", [BIA]: "bia", [CAIO]: "caio" },
      uids: { [ME]: "u-ana", [BIA]: "u-bia", [CAIO]: "u-caio" },
    } as Room;
    return {
      room,
      agents: [],
      agentsByFull: {},
      rooms: [],
      colleagues: [],
      upload: () => Promise.reject(new Error("offline")),
      run: runReply,
    };
  };
  // What the room stored of each reply (the thread's copy, with its client_id), by thread.
  const posted: Record<string, Message[]> = {};
  let nextId = 100;
  const held: (() => void)[] = [];
  const sends: (string | undefined)[] = [];
  (window as unknown as { __triageSends: typeof sends }).__triageSends = sends;
  (window as unknown as { __triageReply: () => void }).__triageReply = () =>
    held.splice(0).forEach((go) => go());
  async function runReply(command: RoomCommand): Promise<CommandOutcome> {
    const mode = params.get("reply");
    if (command.t === "msg") sends.push(command.client_id);
    if (mode === "fail" || (mode === "retry" && sends.length === 1))
      return { ok: false, error: "forbidden" };
    if (mode === "wait" || mode === "retry")
      await new Promise<void>((go) => held.push(go));
    if (command.t === "msg" && command.thread)
      (posted[command.thread] ??= []).push({
        ...line(now, nextId++, ME, 0, command.text ?? ""),
        thread: command.thread,
        client_id: command.client_id,
        sent_via: "web",
      });
    return { ok: true };
  }
  const vb = {
    t,
    name: (email: string) => email.split("@")[0]!,
    avatarVersion: () => null,
    hhmm: (ts: number) =>
      new Date(ts).toLocaleTimeString(language === "en" ? "en-US" : "pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }),
    waiting: () => false,
    locale: language === "en" ? "en-US" : "pt-BR",
    ago: (ts: number) => {
      const m = Math.max(1, Math.round((Date.now() - ts) / min));
      return m < 60 ? `${m} min` : `${Math.round(m / 60)} h`;
    },
  } as unknown as ChatBridge;
  // ?state=: the summary after a triage, as the app keeps it (brief.ts BriefLocal) under its message.
  const startAt = params.get("state");
  if (startAt === "end" || startAt === "endline" || startAt === "continue") {
    const keys = [
      "r1/t1",
      "r1/t2",
      "r3/t5",
      "r3/t6",
      "r2/t7",
      "r2/t3",
      "r2/t4",
      "r1/t8",
      "r2/t9",
      "r3/t10",
      "r1/t11",
    ];
    const did: Receipt["did"][] = [
      "done",
      "replied",
      "dismissed",
      "dismissed",
      "snoozed",
      "done",
      "done",
      "kept",
      "reminded",
      "snoozed",
      "done",
    ];
    const upto = startAt === "continue" ? 3 : keys.length;
    const receipts: Receipt[] = keys
      .slice(0, upto)
      .map((key, i) => ({ key, title: key, did: did[i]! }));
    saveBriefLocal(`inbox:${message.id}`, {
      gone: keys.slice(0, upto),
      receipts,
      triage: null,
      end: startAt !== "continue",
      ...(startAt === "endline" ? { endSeen: true } : {}),
    });
  }
  return { brief, message, port, vb };
}

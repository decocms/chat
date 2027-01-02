// The composer's drafts (composer/drafts.ts): what is in the browser's storage at each step of a send, and in which
// order the storage, the lists and the room hear of it. Written against the Svelte stores that this code had, and kept
// as it was when it moved to cells: only `now` and `keep` below changed.
import { afterEach, expect, test } from "bun:test";
import { get } from "svelte/store";
import type { Room } from "../shared/room";
import type { CommandOutcome, RoomCommand } from "../shared/commands";
import {
  createComposerDrafts,
  type ComposerEntry,
} from "../web/features/composer/drafts";
import type { VoiceRecording } from "../web/features/voice/recorder";
import { computed, watch } from "../web/lib/cell.svelte";
import { memoryVoices } from "../web/features/voice/store";

/** The value now, as code outside components reads it. */
const now = <T>(source: Parameters<typeof get<T>>[0] | { peek(): T }) =>
  "peek" in source ? source.peek() : get(source);

const keep = (entry: ComposerEntry, recording: VoiceRecording | null) =>
  entry.keepVoice(recording);

const ME = "ana@x.test",
  scope = (thread = "main") => ({ account: ME, roomId: "r1", thread });
const room = (more: object = {}) =>
  ({
    id: "r1",
    me: ME,
    members: [ME],
    messages: [],
    origins: [],
    epics: [{ id: "t1", title: "Um", tasks: [] }],
    files: [],
    book: { title: "Sala" },
    ...more,
  }) as unknown as Room;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const page = globalThis as { window?: unknown };
const before = page.window;
afterEach(() => {
  page.window = before;
});
/** The drafts of one page, and a list of all that they do outside. */
function app(
  saved: { drafts?: [string, object][]; outbox?: [string, object[]][] } = {},
) {
  const log: string[] = [];
  const drafts = new Map(saved.drafts),
    unsent = new Map(saved.outbox);
  const short = (id: string) => (JSON.parse(id) as string[])[2];
  let answer: (command: RoomCommand) => Promise<CommandOutcome> = () =>
    new Promise(() => {});
  const voices = memoryVoices();
  const owner = createComposerDrafts(
    { now: () => 0, schedule: () => 0, cancel() {} },
    {
      read: (id: string) => drafts.get(id),
      write(id: string, draft: { text: string }) {
        drafts.set(id, draft);
        log.push(`save draft ${short(id)} "${draft.text}"`);
      },
      remove(id: string) {
        drafts.delete(id);
        log.push(`forget draft ${short(id)}`);
      },
      all: () => [...drafts].map(([key, draft]) => ({ key, draft })),
      clear() {},
    } as never,
    {
      read: (id: string) => unsent.get(id) ?? [],
      write(id: string, items: { text: string; status: string }[]) {
        unsent.set(id, items);
        log.push(
          `save outbox ${short(id)} [${items.map((one) => `${one.text} ${one.status}`).join(", ")}]`,
        );
      },
      clear() {},
    } as never,
    undefined,
    {
      store: {
        ...voices,
        write(id, sound) {
          voices.write(id, sound);
          log.push("save sound");
        },
        remove(id) {
          voices.remove(id);
          log.push("forget sound");
        },
      },
      transcribe: async () => ({ text: "falado" }),
    },
  );
  owner.onsent(({ thread }) => log.push(`sent in ${thread}`));
  let held = false;
  const hold = (next: boolean) => () => {
    if (held !== next) log.push(next ? "page held" : "page free");
    held = next;
  };
  page.window = {
    addEventListener: hold(true),
    removeEventListener: hold(false),
  };
  const lists = () => [
    now(owner.unsentChanges),
    now(owner.sendingChanges),
    now(owner.changes),
  ];
  return {
    owner,
    log,
    drafts,
    unsent,
    /** Runs `act` and gives what it did in the same tick, and which lists it told ("unsent", "sending"). */
    did(act: () => unknown) {
      log.length = 0;
      const was = lists();
      void act();
      const is = lists();
      return [
        ...log,
        ...(is[0] !== was[0] ? ["list: unsent"] : []),
        ...(is[1] !== was[1] ? ["list: sending"] : []),
      ];
    },
    answers(next: typeof answer) {
      answer = next;
    },
    open(thread = "main", snapshot = room()) {
      const entry = owner.entry(scope(thread));
      const sync = (value: Room) =>
        entry.sync(
          value,
          (command) => {
            log.push(`command ${command.t}`);
            return answer(command);
          },
          async () => ({ id: "f1", author: ME, name: "voz" }) as never,
          true,
        );
      sync(snapshot);
      return { entry, sync };
    },
  };
}

test("a letter is saved in its own call; the lists hear only that a draft starts or ends", () => {
  const { did, open, log } = app();
  const { entry } = open();
  expect(log).toEqual([]);
  expect(did(() => entry.edit("o"))).toEqual([
    'save draft main "o"',
    "list: unsent",
  ]);
  expect(did(() => entry.edit("oi"))).toEqual([
    'save draft main "oi"',
    "list: unsent",
  ]);
  expect(did(() => entry.edit("oi"))).toEqual([]);
  expect(did(() => entry.edit(""))).toEqual([
    "forget draft main",
    "list: unsent",
  ]);
});

test("with the composer on screen, the lists do not hear each letter, and hear the text when it leaves", () => {
  const { did, open, owner } = app();
  const { entry } = open();
  let leave = () => {};
  expect(did(() => (leave = entry.attachFocus(() => {})))).toEqual([]);
  expect(did(() => entry.edit("o"))).toEqual([
    'save draft main "o"',
    "list: unsent",
  ]);
  expect(did(() => entry.edit("oi"))).toEqual(['save draft main "oi"']);
  const map = owner.unsent(ME, "r1");
  expect([...map]).toEqual([["main", "oi"]]);
  expect(owner.unsent(ME, "r1")).toBe(map);
  expect(did(leave)).toEqual(["list: unsent"]);
});

test("a send: saved as unsent, then told, then the box is empty, then the room gets it", async () => {
  const { did, open, answers } = app();
  const { entry, sync } = open();
  entry.edit("oi");
  answers(async () => ({ ok: true }) as CommandOutcome);
  expect(did(() => entry.submit())).toEqual([
    "save outbox main [oi sending]",
    "sent in main",
    "forget draft main",
    "command msg",
    "list: unsent",
    "list: sending",
  ]);
  const { clientId } = now(entry.outbox)[0]!;
  await settle();
  expect(now(entry.outbox)).toHaveLength(1);
  const copy = { id: 1, thread: "main", author: ME, client_id: clientId };
  expect(did(() => sync(room({ messages: [copy] })))).toEqual([
    "save outbox main []",
    "list: sending",
  ]);
  expect(now(entry.state).notice).toBe("sent");
});

test("a refused send: saved as failed, sent again by hand, and removed", async () => {
  const { did, open, answers, log } = app();
  const { entry } = open();
  entry.edit("oi");
  answers(async () => ({ ok: false, error: "forbidden" }));
  void entry.submit();
  log.length = 0;
  await settle();
  expect(log).toEqual(["save outbox main [oi failed]"]);
  const { clientId } = now(entry.outbox)[0]!;
  expect(did(() => entry.retry(clientId))).toEqual([
    "sent in main",
    "save outbox main [oi sending]",
    "command msg",
    "list: sending",
  ]);
  await settle();
  expect(did(() => entry.discard(clientId))).toEqual([
    "save outbox main []",
    "list: sending",
  ]);
});

test("back with what the browser kept: nothing is written before you do something, and what was sending goes once", () => {
  const id = JSON.stringify([ME, "r1", "main"]);
  const item = {
    clientId: "c1",
    thread: "main",
    text: "oi",
    files: [],
    ts: 1,
    baseline: 0,
    status: "sending",
  };
  const { owner, log, did, open } = app({
    drafts: [[id, { text: "rascunho", quotes: [], replyId: 7 }]],
    outbox: [[id, [item]]],
  });
  expect([...owner.unsent(ME, "r1")]).toEqual([["main", "rascunho"]]);
  expect(did(() => owner.entry(scope()))).toEqual([]);
  expect(now(owner.entry(scope()).state)).toMatchObject({
    text: "rascunho",
    replyId: 7,
  });
  open();
  expect(log).toEqual(["save outbox main [oi sending]", "command msg"]);
});

test("a recording that waits in the box holds the page, until it goes or the account does", () => {
  const { did, open, owner } = app();
  const { entry } = open();
  const recording = { blob: new Blob(["som"]), ms: 900, levels: [0.5] };
  expect(did(() => keep(entry, recording))).toEqual(["page held"]);
  expect(now(entry.keptVoice)).toBe(recording);
  expect(did(() => keep(entry, null))).toEqual(["page free"]);
  keep(entry, recording);
  expect(did(() => owner.reset())).toEqual([
    "page free",
    "list: unsent",
    "list: sending",
  ]);
});

test("a voice message: its sound is kept before its row", async () => {
  const { did, open, log } = app();
  const { entry } = open();
  const recording = { blob: new Blob(["som"]), ms: 900, levels: [0.5] };
  const voice = { name: "voz.webm", textName: "voz.md", lang: "pt" };
  expect(did(() => entry.sendVoice(recording, voice))).toEqual([
    "save sound",
    "save outbox main [ sending]",
    "sent in main",
    "list: sending",
  ]);
  log.length = 0;
  await settle();
  expect(log).toEqual([
    "save outbox main [ sending]",
    "save outbox main [falado sending]",
    "command msg",
  ]);
});

test("signed out: nothing is written over what the browser kept, and every list hears it", () => {
  const { did, open, owner, drafts, unsent } = app();
  const { entry } = open();
  entry.edit("oi");
  void entry.submit();
  entry.edit("outro");
  expect(did(() => owner.reset())).toEqual(["list: unsent", "list: sending"]);
  expect(now(entry.state).text).toBe("");
  expect(now(entry.outbox)).toEqual([]);
  expect([...drafts.values()]).toMatchObject([{ text: "outro" }]);
  expect([...unsent.values()]).toMatchObject([[{ text: "oi" }]]);
  // A composer that is still on screen writes nowhere.
  expect(did(() => entry.edit("nada"))).toEqual([]);
});

test("the draft of a removed thread: listed as it is, and thrown away with its unsent messages", () => {
  const { did, open, owner } = app();
  const { entry } = open("t1");
  entry.edit("oi");
  const gone = room({ epics: [] });
  expect(owner.orphans(room())).toEqual([]);
  const [orphan] = owner.orphans(gone);
  expect(orphan).toMatchObject({ scope: scope("t1"), state: { text: "oi" } });
  entry.edit("oi!");
  expect(owner.discardOrphan(orphan!, gone)).toBe(false);
  const [last] = owner.orphans(gone);
  expect(did(() => owner.discardOrphan(last!, gone))).toEqual([
    "save outbox t1 []",
    "list: unsent",
    "list: sending",
  ]);
  expect(owner.orphans(gone)).toEqual([]);
});

test("the 65th draft takes the place of an empty one, never of one with text", () => {
  const { owner, log } = app();
  for (let i = 0; i < 64; i++) owner.entry(scope(`t${i}`)).edit("x");
  expect(owner.entry(scope("one more")).available()).toBe(false);
  expect(now(owner.entry(scope("one more")).state).error).toBe("draft-limit");
  owner.entry(scope("t5")).edit("");
  log.length = 0;
  expect(owner.entry(scope("one more")).available()).toBe(true);
  expect(log).toEqual([]);
  expect(owner.entry(scope("t6")).available()).toBe(true);
  expect(now(owner.entry(scope("t6")).state).text).toBe("x");
});

// Only the cells have this one: a cell refuses a write while a value is being made.
test("a component can ask for a draft while it draws, also the 65th, and hears its changes", async () => {
  const { owner } = app();
  for (let i = 0; i < 64; i++) owner.entry(scope(`t${i}`));
  const draft = computed(() => owner.entry(scope("new")));
  const texts: string[] = [];
  const stop = watch(
    () => draft.current.state.current.text,
    (text) => texts.push(text),
  );
  await settle();
  draft.peek().edit("oi");
  await settle();
  expect(texts).toEqual(["", "oi"]);
  expect(draft.peek()).toBe(owner.entry(scope("new")));
  stop();
});

test("files, quotes, a missing reply, a long text and a poll: what the draft says and keeps after each step", async () => {
  const a = app();
  const { entry } = a.open();
  let sending: (
      command: RoomCommand,
    ) => Promise<CommandOutcome> = async () => ({
      ok: true,
    }),
    stored = true;
  const live = (value: Room) =>
    entry.sync(
      value,
      (command) => sending(command),
      async (file) => {
        if (!stored) throw new Error("storage");
        return { id: "f1", author: ME, name: file.name } as never;
      },
      true,
    );
  const said = {
    id: 7,
    thread: "main",
    author: "bia@x.test",
    ts: 7,
    text: "oi",
  };
  live(room({ messages: [said] }));
  /** What the box shows, and what the browser was given, after one step. */
  const step = async (act: () => unknown) => {
    a.log.length = 0;
    const was = now(entry.state);
    void act();
    await settle();
    await settle();
    const s = now(entry.state);
    return [
      s === was ? "same" : `revision ${s.revision}`,
      s.attachments
        .map((one) => `${one.name} ${one.phase} ${one.error ?? ""}`.trim())
        .join(", "),
      `quotes ${s.quotes.length} reply ${s.replyId ?? "-"}`,
      `${s.error}|${s.pollPhase}|${s.pollError}|${s.notice}`,
      ...a.log.map((line) => line.slice(0, 60)),
    ].join("; ");
  };
  const file = (name: string) => new File(["x"], name, { type: "text/plain" });
  const first = () => now(entry.state).attachments[0]!.id;
  const steps: string[] = [];
  const go = async (act: () => unknown) => void steps.push(await step(act));
  await go(() => entry.quote({ text: "um" } as never));
  await go(() => entry.quote({ text: "um" } as never));
  await go(() => entry.removeQuote(3));
  await go(() => entry.removeQuote(0));
  await go(() => entry.addFiles([file("a.txt")]));
  stored = false;
  await go(() => entry.addFiles([file("b.txt")]));
  await go(() => entry.removeFile(first()));
  stored = true;
  await go(() => entry.retryUpload(first()));
  await go(() => entry.retryUpload(first()));
  await go(() => {
    entry.addFiles([file("c.txt")]);
    return entry.submit();
  });
  await go(() =>
    entry.addFiles(Array.from({ length: 30 }, (_, at) => file(`${at}.txt`))),
  );
  for (const one of [...now(entry.state).attachments]) entry.removeFile(one.id);
  await go(() => entry.reply(said as never));
  live(room());
  entry.edit("resposta");
  await go(() => entry.submit());
  await go(() => entry.clearReply());
  entry.edit("x".repeat(20_000));
  stored = false;
  await go(() => entry.submit());
  stored = true;
  await go(() => entry.submit());
  await go(() => entry.createPoll());
  entry.editPoll({ question: "Qual?", options: ["a", "b"] } as never);
  sending = async () => ({ ok: false, error: "timeout" });
  await go(() => entry.createPoll());
  await go(() => entry.reviewPoll());
  await go(() => entry.reviewPoll());
  expect(steps).toEqual([
    'revision 1; ; quotes 1 reply -; |idle||; save draft main ""',
    "same; ; quotes 1 reply -; |idle||",
    "same; ; quotes 1 reply -; |idle||",
    "revision 2; ; quotes 0 reply -; |idle||; forget draft main",
    "revision 3; a.txt ready; quotes 0 reply -; |idle||",
    "revision 4; a.txt ready, b.txt error storage; quotes 0 reply -; |idle||",
    "revision 5; b.txt error storage; quotes 0 reply -; |idle||",
    "revision 5; b.txt ready; quotes 0 reply -; |idle||",
    "same; b.txt ready; quotes 0 reply -; |idle||",
    "revision 6; b.txt ready, c.txt ready; quotes 0 reply -; attachments-pending|idle||",
    "revision 14; b.txt ready, c.txt ready, 0.txt ready, 1.txt ready, 2.txt ready, 3.txt ready, 4.txt ready, 5.txt ready, 6.txt ready, 7.txt ready; quotes 0 reply -; attachments-limit|idle||",
    'revision 25; ; quotes 0 reply 7; attachments-limit|idle||; save draft main ""',
    "revision 26; ; quotes 0 reply 7; reply-missing|idle||",
    'revision 27; ; quotes 0 reply -; reply-missing|idle||; save draft main "resposta"',
    "revision 28; ; quotes 0 reply -; storage|idle||",
    "revision 29; ; quotes 0 reply -; |idle||; save outbox main [ sending]; sent in main; forget draft main",
    "revision 29; ; quotes 0 reply -; |idle|poll-invalid|",
    "revision 29; ; quotes 0 reply -; |unconfirmed|timeout|; sent in main",
    "revision 29; ; quotes 0 reply -; |idle||reviewed",
    "same; ; quotes 0 reply -; |idle||reviewed",
  ]);
  a.owner.dispose();
});

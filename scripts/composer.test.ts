import { expect, test } from "bun:test";
import { get } from "svelte/store";
import { createComposerDrafts } from "../web/features/composer/drafts";
import type { ClientClock as ComposerClock } from "../web/lib/client/clock";
import { storageOutbox } from "../web/features/composer/outbox";
import { MAX_STORED, storageDrafts } from "../web/features/composer/draftStore";
import {
  mediaType,
  normalizeFile,
  fileIssue,
  mentionPicks,
  mentionRank,
  mentionInsert,
  mentionFieldLinks,
  roomPicks,
  roomReference,
  knownMention,
  mentionSpans,
  mentionSegments,
  mentionKey,
  emojiTyped,
  insertAt,
  matchingMessage,
  enterSends,
  touchOnly,
  withChoice,
  goesAsFile,
  LONG_MESSAGE_FILE,
} from "../web/features/composer/model";
import {
  linkEdit,
  shortcutFor,
  shortcutHints,
  toggleCodeBlock,
  toggleMark,
  asUrl,
  toggleLink,
  toggleQuote,
  urlLabel,
  type MarkEdit,
  type MarkdownMark,
} from "../web/features/composer/markdownShortcuts";
import {
  createSpeechController,
  type SpeechRecognizer,
} from "../web/features/composer/speech";
import {
  createTypingSender,
  TYPING_REFRESH_MS,
  typingLine,
} from "../web/features/composer/typing";
import { TYPING_QUIET_MS } from "../web/features/root-room/typers";
import {
  privateAskForOther,
  permissionReply,
  visibleChatMessages,
} from "../web/features/chat/privacy";
import type { Message, Room, Attachment } from "../shared/room";
import type { RoomCommand, CommandOutcome } from "../shared/commands";
import type { UploadFileResult } from "../shared/schemas";
import { MESSAGE_TEXT_LIMIT } from "../shared/composition";
const message = (
  id: number,
  text: string,
  patch: Partial<Message> = {},
): Message => ({
  id,
  thread: "main",
  author: "me@test",
  kind: null,
  text,
  ts: id,
  ...patch,
});
const room = (): Room => ({
  id: "abc123",
  me: "me@test",
  book: { title: "Room", owner: "me@test" },
  members: ["me@test", "you@test"],
  names: { "you@test": "José Silva" },
  online: [],
  typing: {},
  messages: [message(10, "before")],
  epics: [{ id: "epic", title: "Epic", tasks: [] }],
  suggestions: [],
  polls: {},
});
const meta = (id = "aa11"): Attachment => ({
  id,
  name: "report.txt",
  type: "text/plain",
  size: 4,
  author: "me@test",
  ts: 1,
});
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function clock() {
  let next = 0;
  const jobs = new Map<number, () => void>();
  const api: ComposerClock = {
    schedule: (fn) => {
      jobs.set(++next, fn);
      return next;
    },
    cancel: (ticket) => {
      jobs.delete(ticket as number);
    },
  };
  return {
    api,
    jobs,
    fire() {
      const pending = [...jobs.values()];
      jobs.clear();
      for (const job of pending) job();
    },
  };
}
function harness() {
  const timer = clock(),
    drafts = createComposerDrafts(timer.api),
    scope = { account: "me@test", roomId: "abc123", thread: "main" },
    entry = drafts.entry(scope),
    commands: RoomCommand[] = [],
    reply = deferred<CommandOutcome>();
  const request = (command: RoomCommand) => {
    commands.push(command);
    return reply.promise;
  };
  const upload = async () => meta();
  entry.sync(room(), request, upload);
  return { timer, drafts, scope, entry, commands, reply, request, upload };
}
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};
test("file extension/MIME aliases and screenshot names preserve supported upload behavior", async () => {
  for (const [name, type, expected] of [
    ["report.html", "", "text/html"],
    ["report.md", "", "text/markdown"],
    ["report.md", "text/plain", "text/plain"],
    ["data.csv", "application/vnd.ms-excel", "text/csv"],
    ["note.txt", "application/octet-stream", "text/plain"],
    ["audio.m4a", "application/octet-stream", "audio/x-m4a"],
    ["audio.mp3", "audio/mpeg", "audio/mpeg"],
    ["session.har", "", "text/plain"],
    ["data.json", "application/json", "text/plain"],
    ["server.log", "", "text/plain"],
    ["config.yaml", "application/x-yaml", "text/plain"],
    ["feed.xml", "application/xml", "text/plain"],
    ["logo.svg", "image/svg+xml", "image/svg+xml"],
    ["app.zip", "application/zip", "application/zip"],
    ["app.zip", "application/x-zip-compressed", "application/zip"],
    [
      "Case.docx",
      "",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ],
    [
      "plan.xlsx",
      "application/octet-stream",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ],
    ["deck.key", "", "application/vnd.apple.keynote"],
    ["notes.rtf", "text/rtf", "application/rtf"],
    ["photo.heic", "image/heic", "image/heic"],
    ["photo.avif", "", "image/avif"],
    ["clip.mov", "", "video/quicktime"],
    ["clip.webm", "video/webm", "video/webm"],
    ["setup.exe", "", "application/octet-stream"],
  ])
    expect(
      mediaType(normalizeFile(new File(["test"], name, { type }), 0).type),
    ).toBe(expected);
  const screenshot = normalizeFile(
    new File(["x"], "image.png", { type: "image/png" }),
    0,
  );
  expect(screenshot.name).toBe("print-1970-01-01-00-00.png");
  expect(screenshot.type).toBe("image/png");
  expect(await screenshot.text()).toBe("x");
  expect(fileIssue(new File([], "empty.txt", { type: "text/plain" }))).toBe(
    "empty",
  );
  expect(
    fileIssue(
      normalizeFile(
        new File(["x"], "any.exe", { type: "application/x-msdownload" }),
      ),
    ),
  ).toBe(null);
  const bigBinary = new File(["x"], "big.zip", {
    type: "application/octet-stream",
  });
  Object.defineProperty(bigBinary, "size", { value: 10 * 1024 * 1024 + 1 });
  expect(fileIssue(bigBinary)).toBe("size");
  const large = new File(["x"], "large.txt", { type: "text/plain" });
  Object.defineProperty(large, "size", { value: 10 * 1024 * 1024 + 1 });
  expect(fileIssue(large)).toBe("size");
});
test("mention aliases exclude self, include own sandbox, match labels and cap eight; emoji insertion respects selection", () => {
  const r = room();
  expect(mentionPicks("@Jo", 3, r)?.items[0]).toMatchObject({
    email: "you@test",
    handle: "jose",
  });
  expect(mentionPicks("x@Jo", 4, r)).toBeNull();
  expect(
    mentionPicks("@", 1, r, {}, [
      { email: r.me, name: "sandbox" },
      { email: "you@test", name: "foreign" },
    ])?.items.map((item) => item.handle),
  ).toEqual(["jose", "me-sandbox", "room"]);
  expect(mentionPicks("@ro", 3, r)?.items.map((item) => item.handle)).toEqual([
    "room",
  ]);
  // Each agent keeps its kind: the @ list draws its mark from it, as the agents list does.
  expect(
    mentionPicks("@", 1, r, {}, [
      { email: r.me, name: "claude", kind: "claude" },
      { email: r.me, name: "codex", kind: "codex" },
    ])
      ?.items.filter((item) => item.agent)
      .map((item) => [item.handle, item.kind]),
  ).toEqual([
    ["me-claude", "claude"],
    ["me-codex", "codex"],
  ]);
  // Another person's live agent by its full form, <handle>-<agent> (refs plan): found by the person's handle, name and
  // by the agent's name, with its id for `mentions`.
  const withHandles = { ...r, handles: { "you@test": "jose" } };
  const roster = [
    { email: r.me, name: "claude", agent_id: "a_me" },
    { email: "you@test", name: "claude", agent_id: "a_you" },
  ];
  for (const typed of ["@jo", "@jose-c", "@silva", "@clau"])
    expect(
      mentionPicks(typed, typed.length, withHandles, {}, roster)
        ?.items.filter((item) => item.agent_id === "a_you")
        .map((item) => [item.handle, item.agent]),
    ).toEqual([["jose-claude", true]]);
  expect(
    mentionPicks("@", 1, withHandles, {}, roster)
      ?.items.filter((item) => item.agent)
      .map((item) => item.handle),
  ).toEqual(["me-claude", "jose-claude"]);
  expect(insertAt("hello world", 6, 11, "🔥")).toEqual({
    text: "hello 🔥",
    caret: 8,
  });
});
test("a channel bot with a live seat is in the @ list by its own @name, and a pick links its id", () => {
  const r = room();
  const bot = {
    email: "bot-0123456789abcdef@channel.invalid",
    name: "Suporte",
    agent_id: "a_bot",
    kind: "channel",
  };
  const picks = mentionPicks("@sup", 4, r, {}, [bot])!.items;
  expect(picks).toHaveLength(1);
  expect(picks[0]).toMatchObject({
    handle: "suporte",
    agent: true,
    kind: "channel",
    agent_id: "a_bot",
  });
  // The link carries the seat id: the server's channel delivery reads it (`linked`), not the handle.
  expect(mentionInsert(picks[0], r)).toContain("a_bot");
  expect(
    mentionPicks("@", 1, r, {}, [bot])?.items.some(
      (i) => i.agent_id === "a_bot",
    ),
  ).toBe(true);
});
// Gimenes (thread 0865958b): the composer showed the raw `@bot-<id>-dex` while editing; the chip reads `@dex`.
test("a picked channel bot reads as its own @name in the field, and the draft keeps its link", () => {
  const r = room();
  const bot = {
    email: "bot-b139a2252ca7c314@channel.invalid",
    name: "dex",
    agent_id: "a_dex",
    kind: "channel",
  };
  const pick = mentionPicks("@de", 3, r, {}, [bot])!.items[0];
  const draft = `olha ${mentionInsert(pick, r, "https://chat.decocms.com")} `;
  expect(draft).toBe("olha [@dex](https://chat.decocms.com/a/a_dex) ");
  const links = mentionFieldLinks(draft, r, [bot], "https://chat.decocms.com/");
  expect(links).toHaveLength(1);
  expect(links[0]).toMatchObject({ kind: "agent", label: "@dex" });
  // An old draft with the internal label is drawn under the bot's name too.
  const old = "[@bot-b139a2252ca7c314-dex](https://chat.decocms.com/a/a_dex)";
  expect(
    mentionFieldLinks(old, r, [bot], "https://chat.decocms.com/")[0].label,
  ).toBe("@dex");
  // A person's agent keeps its full form.
  const ana = { email: "you@test", name: "claude", agent_id: "a_1" };
  expect(
    mentionFieldLinks(
      "[@you-claude](https://chat.decocms.com/a/a_1)",
      r,
      [ana],
      "https://chat.decocms.com/",
    )[0].label,
  ).toBe("@you-claude");
});
test("the @ list finds a partial anywhere in a handle, name or email, accents and case ignored, best match first", () => {
  // A handle whose name gives only the first name: a piece of the surname finds them only in the handle.
  const r: Room = {
    ...room(),
    members: [
      "me@test",
      "m.silva@test",
      "ana.lucia@test",
      "joao@test",
      "lucas@test",
    ],
    names: {
      "m.silva@test": "Marlúcio",
      "ana.lucia@test": "Ana Lúcia",
      "joao@test": "João Teste",
      "lucas@test": "Lucas",
    },
    handles: {
      "m.silva@test": "marlucio",
      "ana.lucia@test": "analucia",
      "joao@test": "joaoteste",
      "lucas@test": "lucasferreira",
    },
  };
  const handles = (
    typed: string,
    agents: Parameters<typeof mentionPicks>[4] = [],
  ) =>
    mentionPicks(typed, typed.length, r, {}, agents)?.items.map(
      (item) => item.handle,
    );
  expect(handles("@ferr")).toEqual(["lucasferreira"]);
  expect(handles("@FERR")).toEqual(["lucasferreira"]);
  // Handle prefix, then a name's start, then a word's start, then anywhere; each tier keeps the members' order.
  expect(handles("@luc")).toEqual(["lucasferreira", "analucia", "marlucio"]);
  expect(handles("@lúc")).toEqual(["lucasferreira", "analucia", "marlucio"]);
  expect(handles("@lucasferreira")?.[0]).toBe("lucasferreira");
  expect(handles("@joao")).toEqual(["joaoteste"]);
  expect(handles("@joão")).toEqual(["joaoteste"]);
  expect(handles("@teste")).toEqual(["joaoteste"]);
  // The email before the @ counts, its domain does not.
  expect(handles("@silva")).toEqual(["marlucio"]);
  expect(handles("@test")).toEqual(["joaoteste"]);
  // Another person's agent by its full form, typed with or without the dash, or by the agent's name alone.
  const roster = [{ email: "lucas@test", name: "claude", agent_id: "a_lucas" }];
  for (const typed of [
    "@lucasferreiraclaude",
    "@lucasferreira-cl",
    "@claude",
    "@clau",
    "@reiracla",
  ])
    expect(handles(typed, roster)).toContain("lucasferreira-claude");
  expect(handles("@claude", roster)?.[0]).toBe("lucasferreira-claude");
  for (const typed of ["@xqzv", "@zzlucas", "@ferreirax"])
    expect(handles(typed, roster)).toEqual([]);
  // Your own agents stay above other people's agents, even when theirs match better.
  const both = [
    { email: "lucas@test", name: "claude", agent_id: "a_lucas" },
    { email: r.me, name: "claude", agent_id: "a_me" },
  ];
  for (const typed of ["@claude", "@claud", "@CLAU"])
    expect(
      mentionPicks(typed, typed.length, r, {}, both)
        ?.items.filter((item) => item.agent)
        .map((item) => item.handle),
    ).toEqual(["me-claude", "lucasferreira-claude"]);
  expect(handles("@lucasferreira-claude", both)).toEqual([
    "lucasferreira-claude",
  ]);
  const mixed = [
    { email: "lucas@test", name: "claude", agent_id: "a_lucas" },
    { email: r.me, name: "my-claude", agent_id: "a_me" },
  ];
  expect(
    handles("@claude", mixed)?.filter((handle) => handle.includes("claude")),
  ).toEqual(["me-my-claude", "lucasferreira-claude"]);
  // Nothing typed: everyone in the room's order, as before.
  expect(handles("@")).toEqual([
    "marlucio",
    "analucia",
    "joaoteste",
    "lucasferreira",
    "room",
  ]);
});
test("a typed :shortcode suggests emoji after two letters, prefix matches first, not once closed", () => {
  expect(emojiTyped("oi :f", 5)).toBeNull();
  const fire = emojiTyped("oi :fi", 6);
  expect(fire?.start).toBe(3);
  expect(fire?.items[0]).toEqual({ emoji: "🔥", name: "fire" });
  expect(fire!.items.length).toBeLessThanOrEqual(8);
  // One row per emoji even when two names share it (thumbsup / +1).
  const thumbs = emojiTyped(":thumbs", 7)!.items.map((item) => item.emoji);
  expect(new Set(thumbs).size).toBe(thumbs.length);
  expect(emojiTyped("10:30", 5)).toBeNull();
  expect(emojiTyped("oi :fire:", 9)).toBeNull();
  expect(emojiTyped("oi :zzzzqq", 10)).toBeNull();
  expect(emojiTyped("(:ROCK", 6)?.items[0].emoji).toBe("🚀");
});
test("known mentions in a draft are spans, segments and one unit for Backspace, Delete and arrows", () => {
  const r = room(),
    known = (handle: string) => knownMention(handle, r);
  expect(["jose", "José", "you", "chat", "room", "todos"].map(known)).toEqual([
    true,
    true,
    true,
    true,
    true,
    true,
  ]);
  expect(known("nobody")).toBe(false);
  // @chat is deco.chat's own voice; the old @vibe is no longer tinted in the composer.
  expect(known("vibe")).toBe(false);
  const text = "oi @jose e @nobody (@chat) x@jose @vibe";
  expect(mentionSpans(text, known)).toEqual([
    [3, 8],
    [20, 25],
  ]);
  expect(
    mentionSegments(text, known)
      .filter((part) => part.mention)
      .map((part) => part.text),
  ).toEqual(["@jose", "@chat"]);
  expect(mentionSegments("plain", known)).toEqual([
    { text: "plain", mention: false },
  ]);
  // Backspace right after a mention selects all of it; typed by hand it stays letter by letter.
  expect(mentionKey(text, 8, "Backspace", known)).toEqual({ select: [3, 8] });
  expect(mentionKey(text, 8, "Backspace", known, true)).toBeNull();
  expect(mentionKey(text, 3, "Delete", known)).toEqual({ select: [3, 8] });
  expect(mentionKey(text, 8, "ArrowLeft", known)).toEqual({ move: 3 });
  expect(mentionKey(text, 3, "ArrowRight", known)).toEqual({ move: 8 });
  expect(mentionKey(text, 9, "Backspace", known)).toBeNull();
  expect(mentionKey(text, 5, "Backspace", known)).toBeNull();
  expect(mentionKey(text, 8, "Enter", known)).toBeNull();
});
test("account room/thread draft scopes stay separate and reset invalidates old owners", () => {
  const h = harness();
  h.entry.edit("keep main");
  const next = h.drafts.entry({ ...h.scope, thread: "epic" });
  next.edit("keep epic");
  expect(get(h.entry.state).text).toBe("keep main");
  expect(get(next.state).text).toBe("keep epic");
  const other = h.drafts.entry({ ...h.scope, account: "you@test" });
  expect(get(other.state).text).toBe("");
  h.drafts.reset();
  h.entry.edit("late");
  expect(get(h.entry.state).text).toBe("");
  expect(get(h.drafts.entry(h.scope).state).text).toBe("");
});
test("exact file/reply snapshots reject unrelated canonical messages", () => {
  const r = room(),
    snapshot = {
      text: "with file",
      fileIds: ["aa11"],
      replyId: 10,
      baseline: 10,
      revision: 1,
    };
  for (const patch of [
    { files: [meta("bb22")], reply_to: 10 },
    { files: [meta()], reply_to: 9 },
    { files: [meta()], reply_to: 10, kind: "agent" },
  ])
    expect(
      matchingMessage(
        { ...r, messages: [message(11, "with file", patch)] },
        "main",
        snapshot,
      ),
    ).toBeUndefined();
  expect(
    matchingMessage(
      {
        ...r,
        messages: [message(11, "with file", { files: [meta()], reply_to: 10 })],
      },
      "main",
      snapshot,
    )?.id,
  ).toBe(11);
});
test("removed and account-reset uploads abort and late HTTP responses never populate another draft", async () => {
  const h = harness(),
    uploads: {
      signal: AbortSignal;
      reply: ReturnType<typeof deferred<UploadFileResult>>;
    }[] = [];
  h.entry.sync(room(), h.request, (_input, signal) => {
    const reply = deferred<UploadFileResult>();
    uploads.push({ signal, reply });
    return reply.promise;
  });
  h.entry.addFiles([
    new File(["x"], "one.txt", { type: "text/plain" }),
    new File(["x"], "two.txt", { type: "text/plain" }),
    new File(["x"], "three.txt", { type: "text/plain" }),
  ]);
  expect(uploads).toHaveLength(2);
  const first = get(h.entry.state).attachments[0].id;
  h.entry.removeFile(first);
  expect(uploads[0].signal.aborted).toBe(true);
  uploads[0].reply.resolve(meta());
  await flush();
  expect(get(h.entry.state).attachments.some((item) => item.id === first)).toBe(
    false,
  );
  h.drafts.reset();
  for (const job of uploads) job.reply.resolve(meta());
  await flush();
  expect(get(h.entry.state).attachments).toHaveLength(0);
  expect(get(h.drafts.entry(h.scope).state).attachments).toHaveLength(0);
});
test("component-only detach releases stale request/focus without losing text draft", async () => {
  const h = harness();
  let focused = 0;
  const detach = h.entry.attachFocus(() => focused++);
  h.entry.edit("preserve");
  detach();
  h.entry.focus();
  await h.entry.submit();
  expect(focused).toBe(0);
  expect(h.commands).toHaveLength(0);
  expect(get(h.entry.state).text).toBe("preserve");
  h.entry.sync(room(), h.request, h.upload);
  const detachNext = h.entry.attachFocus(() => focused++);
  h.entry.focus();
  expect(focused).toBe(1);
  detachNext();
});
test("poll create retains form until ACK plus new canonical poll, and uncertain form is not resubmitted", async () => {
  const h = harness();
  h.entry.editPoll({
    question: "Question",
    options: [" A ", "B", ""],
    multi: true,
  });
  const pending = h.entry.createPoll();
  h.reply.resolve({ ok: true });
  await pending;
  expect(get(h.entry.state).poll.question).toBe("Question");
  expect(h.commands[0]).toEqual({
    t: "poll.create",
    thread: "main",
    question: "Question",
    options: ["A", "B"],
    multi: true,
  });
  h.entry.sync(
    {
      ...room(),
      messages: [message(11, "", { poll: "p" })],
      polls: {
        p: {
          id: "p",
          question: "Question",
          options: ["A", "B"],
          author: "me@test",
          multi: true,
          closed: false,
          votes: [[], []],
        },
      },
    },
    h.request,
    h.upload,
  );
  expect(get(h.entry.state).poll.question).toBe("");
  const other = harness();
  other.entry.editPoll({ question: "Question", options: ["A", "B"] });
  const unknown = other.entry.createPoll();
  other.reply.resolve({ ok: false, error: "disconnected" });
  await unknown;
  await other.entry.createPoll();
  expect(other.commands).toHaveLength(1);
  expect(get(other.entry.state).poll.question).toBe("Question");
});
test("private asks and permission answers retain exact legacy visibility without mutating room state", () => {
  const own = message(1, "⏸ Seu Claude pede permissão", {
      kind: "agent",
      choices: '{"options":["Aprovar","Negar"]}',
    }),
    foreign = { ...own, id: 2, author: "you@test" },
    answer = message(3, "Aprovar", { reply_to: 1 }),
    foreignReply = message(4, "ok", { reply_to: 2 }),
    ordinary = message(5, "normal");
  const r = {
    ...room(),
    messages: [own, foreign, answer, foreignReply, ordinary],
  };
  expect(privateAskForOther(r, foreign)).toBe(true);
  expect(permissionReply(r, answer)).toBe(true);
  expect(visibleChatMessages(r, "main").map((m) => m.id)).toEqual([1, 5]);
  expect(r.messages).toHaveLength(5);
});

test("partial sandbox metadata cannot throw or insert null handles", () => {
  const picks = mentionPicks("@sa", 3, room(), {}, [
    { email: "me@test", name: null },
    { email: "me@test", name: "" },
    { email: "me@test", name: "sandbox" },
  ]);
  expect(picks?.items.map((item) => item.handle)).toEqual([
    "me-sandbox",
    "room",
  ]);
});

test("origin-only private parents hide replies and invalidate selected reply without losing text", async () => {
  const h = harness(),
    q = message(20, "ordinary", { kind: "agent", author: "you@test" });
  h.entry.sync({ ...room(), messages: [q] }, h.request, h.upload);
  h.entry.edit("retain reply");
  h.entry.reply(q);
  const secret = { ...q, text: "❓ Seu Claude asks privately" };
  h.entry.sync(
    { ...room(), messages: [], origins: [secret] },
    h.request,
    h.upload,
  );
  await h.entry.submit();
  expect(h.commands).toHaveLength(0);
  expect(get(h.entry.state).text).toBe("retain reply");
  expect(get(h.entry.state).error).toBe("reply-missing");
  const child = message(21, "answer", { reply_to: 20 });
  expect(
    visibleChatMessages(
      { ...room(), messages: [child], origins: [secret] },
      "main",
    ),
  ).toHaveLength(0);
});

test("speech hold/tap and fast typing preserve the selection without implicit sending", () => {
  const timer = clock();
  let value = "before selected after",
    start = 7,
    end = 15,
    revision = 0,
    recording = false,
    starts = 0;
  const rec: SpeechRecognizer = {
    lang: "",
    continuous: false,
    interimResults: false,
    onresult: null,
    onerror: null,
    onend: null,
    start() {
      starts++;
    },
    stop() {
      this.onend?.({});
    },
    abort() {},
  };
  const speech = createSpeechController({
    factory: () => rec,
    locale: "en-US",
    clock: timer.api,
    read: () => ({ text: value, start, end, revision }),
    write: (text, at) => {
      value = text;
      revision++;
      start = end = at ?? text.length;
    },
    canStart: () => true,
    recording: (on) => (recording = on),
    error: () => {},
    ended: () => {},
  });
  let prevented = 0;
  speech.keydown({ key: " ", preventDefault: () => prevented++ });
  speech.keyup({ key: " " });
  expect(value).toBe("before   after");
  expect(starts).toBe(0);
  speech.keydown({ key: " ", preventDefault: () => prevented++ });
  speech.keydown({ key: "x", preventDefault: () => {} });
  expect(value).toBe("before    after");
  speech.keyup({ key: " " });
  expect(starts).toBe(0);
  speech.keydown({ key: " ", preventDefault: () => prevented++ });
  timer.fire();
  expect(recording).toBe(true);
  expect(rec.lang).toBe("en-US");
  rec.onresult?.({ results: [[{ transcript: "spoken" }]] });
  expect(value).toBe("before    after spoken");
  speech.keyup({ key: " " });
  expect(recording).toBe(false);
  expect(prevented).toBe(3);
  speech.dispose();
});
test("a tap on Space shows its space at keydown; a hold that becomes dictation takes it back", () => {
  const timer = clock();
  let value = "hello",
    start = 5,
    end = 5,
    revision = 0,
    recording = false;
  const rec: SpeechRecognizer = {
    lang: "",
    continuous: false,
    interimResults: false,
    onresult: null,
    onerror: null,
    onend: null,
    start() {},
    stop() {
      this.onend?.({});
    },
    abort() {},
  };
  const speech = createSpeechController({
    factory: () => rec,
    locale: "pt-BR",
    clock: timer.api,
    read: () => ({ text: value, start, end, revision }),
    write: (text, at) => {
      value = text;
      revision++;
      start = end = at ?? text.length;
    },
    canStart: () => true,
    recording: (on) => (recording = on),
    error: () => {},
    ended: () => {},
  });
  // A tap: the space is in the field before the key goes up, and only once.
  speech.keydown({ key: " ", preventDefault: () => {} });
  expect(value).toBe("hello ");
  expect(start).toBe(6);
  speech.keyup({ key: " " });
  expect(value).toBe("hello ");
  // A tap, then the next letter before the key goes up: one space, then the letter's own input (the editor writes it).
  const type = (letter: string) => {
    value = value.slice(0, start) + letter + value.slice(end);
    start = end = start + letter.length;
  };
  speech.keydown({ key: " ", preventDefault: () => {} });
  speech.keydown({ key: "w", preventDefault: () => {} });
  type("w");
  speech.keyup({ key: " " });
  expect(value).toBe("hello  w");
  expect(start).toBe(8);
  // A held key repeats: no more spaces.
  speech.keydown({ key: " ", preventDefault: () => {} });
  speech.keydown({ key: " ", repeat: true, preventDefault: () => {} });
  expect(value).toBe("hello  w ");
  // It becomes dictation: the space it typed goes away, and the words go where the caret was.
  timer.fire();
  expect(recording).toBe(true);
  expect(value).toBe("hello  w");
  rec.onresult?.({ results: [[{ transcript: "spoken" }]] });
  expect(value).toBe("hello  w spoken");
  speech.keyup({ key: " " });
  expect(recording).toBe(false);
  // A forward selection made while the key is held: the field is not as the tap left it, so its space stays.
  value = "ab";
  start = end = 1;
  speech.keydown({ key: " ", preventDefault: () => {} });
  expect(value).toBe("a b");
  end = 3;
  timer.fire();
  expect(value).toBe("a b");
  speech.keyup({ key: " " });
  speech.dispose();
});
test("speech modifiers/IME do not hijack Space and stopped owners ignore stale results", () => {
  const timer = clock();
  let text = "draft",
    revision = 0,
    active = true,
    recording = false,
    error = "",
    aborts = 0;
  const rec: SpeechRecognizer = {
    lang: "",
    continuous: false,
    interimResults: false,
    onresult: null,
    onerror: null,
    onend: null,
    start() {},
    stop() {},
    abort() {
      aborts++;
    },
  };
  const speech = createSpeechController({
    factory: () => rec,
    locale: "pt-BR",
    clock: timer.api,
    read: () => ({ text, revision, start: text.length, end: text.length }),
    write: (value) => {
      text = value;
      revision++;
    },
    canStart: () => active,
    recording: (on) => (recording = on),
    error: (message) => (error = message),
    ended: () => {},
  });
  let prevented = 0;
  for (const flags of [
    { ctrlKey: true },
    { metaKey: true },
    { altKey: true },
    { isComposing: true },
  ])
    expect(
      speech.keydown({ key: " ", ...flags, preventDefault: () => prevented++ }),
    ).toBe(false);
  expect(prevented).toBe(0);
  speech.start();
  const late = rec.onresult;
  speech.cancel();
  late?.({ results: [[{ transcript: "late" }]] });
  expect(text).toBe("draft");
  expect(recording).toBe(false);
  speech.start();
  rec.onerror?.({ error: "not-allowed" });
  expect(error).toBe("not-allowed");
  expect(recording).toBe(false);
  speech.start();
  text = "edited independently";
  revision++;
  rec.onresult?.({ results: [[{ transcript: "overwrite" }]] });
  expect(text).toBe("edited independently");
  expect(recording).toBe(false);
  speech.start();
  active = false;
  rec.onresult?.({ results: [[{ transcript: "wrong room" }]] });
  expect(text).toBe("edited independently");
  expect(aborts).toBeGreaterThan(1);
  speech.dispose();
});
test("unsupported speech capability leaves ordinary keyboard behavior intact", () => {
  let prevented = false;
  const speech = createSpeechController({
    locale: "pt-BR",
    read: () => ({ text: "", start: 0, end: 0, revision: 0 }),
    write: () => {},
    canStart: () => true,
    recording: () => {},
    error: () => {},
    ended: () => {},
  });
  expect(speech.supported).toBe(false);
  expect(
    speech.keydown({ key: " ", preventDefault: () => (prevented = true) }),
  ).toBe(false);
  expect(prevented).toBe(false);
  speech.dispose();
});

test("deleted-thread drafts remain reviewable only in their original account/room and discard requires an unchanged snapshot", () => {
  const bag = createComposerDrafts();
  const r = room();
  const scope = { account: r.me, roomId: r.id, thread: "epic" };
  const entry = bag.entry(scope);
  entry.edit("Keep original content");
  expect(bag.orphans(r)).toEqual([]);
  const removed = { ...r, epics: [] };
  const [snapshot] = bag.orphans(removed);
  expect(snapshot?.state.text).toBe("Keep original content");
  expect(bag.orphans({ ...removed, me: "other@test" })).toEqual([]);
  expect(bag.orphans({ ...removed, id: "other-room" })).toEqual([]);
  if (!snapshot) throw new Error("missing draft");
  expect(bag.discardOrphan(snapshot, r)).toBe(false);
  entry.edit("Independent edit");
  expect(bag.discardOrphan(snapshot, removed)).toBe(false);
  const fresh = bag.orphans(removed)[0];
  if (!fresh) throw new Error("missing updated draft");
  expect(bag.discardOrphan(fresh, removed)).toBe(true);
  expect(bag.orphans(removed)).toEqual([]);
  expect(bag.entry(scope)).not.toBe(entry);
  bag.reset();
  expect(bag.orphans(removed)).toEqual([]);
  bag.dispose();
});
test("matching by client_id: another tab's row with the same text is not this send", () => {
  const r = room(),
    snapshot = {
      text: "ok",
      fileIds: [],
      baseline: 10,
      revision: 1,
      clientId: "mine-1234",
    };
  expect(
    matchingMessage(
      { ...r, messages: [message(11, "ok", { client_id: "other-1234" })] },
      "main",
      snapshot,
    ),
  ).toBeUndefined();
  expect(
    matchingMessage(
      { ...r, messages: [message(9, "ok", { client_id: "mine-1234" })] },
      "main",
      snapshot,
    )?.id,
  ).toBe(9);
  // A row without a client_id (an older server) still matches by content.
  expect(
    matchingMessage({ ...r, messages: [message(11, "ok")] }, "main", snapshot)
      ?.id,
  ).toBe(11);
});

/** A Storage over a Map, as the browser's localStorage (the drafts' store). */
function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  };
}

test("a draft's text and reply come back from storage after the drafts are gone (leave, reload), and a cleared draft leaves storage (Gimenes #4172)", () => {
  const storage = memoryStorage();
  const r = room();
  const scope = { account: r.me, roomId: r.id, thread: "main" };
  const first = createComposerDrafts(undefined, storageDrafts(storage));
  first.entry(scope).edit("half a thought");
  first.entry(scope).state.update((s) => ({ ...s, replyId: 7 }));
  first.dispose();
  // A new page: a new drafts bag reads the same storage.
  const again = createComposerDrafts(undefined, storageDrafts(storage));
  const state = get(again.entry(scope).state);
  expect(state.text).toBe("half a thought");
  expect(state.replyId).toBe(7);
  // Another account or thread does not get it.
  expect(get(again.entry({ ...scope, account: "other@test" }).state).text).toBe(
    "",
  );
  expect(get(again.entry({ ...scope, thread: "epic" }).state).text).toBe("");
  again
    .entry(scope)
    .state.update((s) => ({ ...s, text: "", replyId: undefined }));
  expect(storage.length).toBe(0);
});

test("the unsent drafts of a room, by thread: typed text, quotes and files count, a blank box and a reply alone do not; a sent or cleared draft leaves; a reload keeps them", async () => {
  const storage = memoryStorage();
  const r = room();
  const main = { account: r.me, roomId: r.id, thread: "main" };
  const first = createComposerDrafts(undefined, storageDrafts(storage));
  let ticks = 0;
  first.changes.subscribe(() => ticks++);
  expect([...first.unsent(r.me, r.id)]).toEqual([]);
  const before = ticks;
  first.entry(main).edit("  half a\nthought  ");
  expect(ticks).toBeGreaterThan(before);
  expect([...first.unsent(r.me, r.id)]).toEqual([["main", "half a thought"]]);
  // Only spaces, or only a reply: not a draft.
  first.entry({ ...main, thread: "epic" }).edit("   ");
  first
    .entry({ ...main, thread: "epic" })
    .state.update((s) => ({ ...s, replyId: 10 }));
  expect([...first.unsent(r.me, r.id).keys()]).toEqual(["main"]);
  // A quote or a file with no text is a draft: the row shows its name.
  first.entry({ ...main, thread: "epic" }).quote({ label: "Doc", text: "x" });
  expect(first.unsent(r.me, r.id).get("epic")).toBe("Doc");
  first.entry({ ...main, thread: "epic" }).removeQuote(0);
  const files = first.entry({ ...main, thread: "epic" });
  files.sync(
    r,
    async () => ({ ok: true }),
    async () => meta(),
  );
  files.addFiles([new File(["data"], "report.txt", { type: "text/plain" })]);
  expect(first.unsent(r.me, r.id).get("epic")).toBe("report.txt");
  files.removeFile(get(files.state).attachments[0]!.id);
  expect(first.unsent(r.me, r.id).has("epic")).toBe(false);
  // Another room and another account have their own.
  first.entry({ ...main, roomId: "other1" }).edit("elsewhere");
  expect([...first.unsent(r.me, r.id).keys()]).toEqual(["main"]);
  expect([...first.unsent("other@test", r.id)]).toEqual([]);
  first.dispose();
  // A new page: no composer was opened yet, the browser's copy answers.
  const again = createComposerDrafts(undefined, storageDrafts(storage));
  expect([...again.unsent(r.me, r.id)]).toEqual([["main", "half a thought"]]);
  // Cleared by hand.
  again.entry(main).edit("");
  expect([...again.unsent(r.me, r.id)]).toEqual([]);
  // Sent: the box empties at once, so the draft is gone at once.
  const entry = again.entry(main);
  entry.sync(
    r,
    async () => ({ ok: true }),
    async () => meta(),
  );
  entry.edit("send me");
  expect(again.unsent(r.me, r.id).get("main")).toBe("send me");
  void entry.submit();
  expect([...again.unsent(r.me, r.id)]).toEqual([]);
  again.dispose();
});

test("the thread list hears of a draft in an open composer only when it starts or ends, not on each key", () => {
  const storage = memoryStorage();
  const r = room();
  const scope = { account: r.me, roomId: r.id, thread: "epic" };
  const drafts = createComposerDrafts(undefined, storageDrafts(storage));
  let unsentTicks = 0,
    sendingTicks = 0;
  drafts.unsentChanges.subscribe(() => unsentTicks++);
  drafts.sendingChanges.subscribe(() => sendingTicks++);
  const entry = drafts.entry(scope);
  const detach = entry.attachFocus(() => {});
  const start = { unsent: unsentTicks, sending: sendingTicks };
  entry.edit("h");
  expect(unsentTicks).toBe(start.unsent + 1);
  for (const text of ["he", "hel", "hell", "hello", "hello world"])
    entry.edit(text);
  expect(unsentTicks).toBe(start.unsent + 1);
  // A read while nothing changed gives the same Map: a list that reads it again does not draw its rows again.
  const shown = drafts.unsent(r.me, r.id);
  expect(shown.get("epic")).toBe("hello world");
  expect(drafts.unsent(r.me, r.id)).toBe(shown);
  expect(sendingTicks).toBe(start.sending);
  entry.edit("");
  expect(unsentTicks).toBe(start.unsent + 2);
  expect(drafts.unsent(r.me, r.id).has("epic")).toBe(false);
  detach();
  drafts.dispose();
});

test("after you leave a thread, its row shows the draft as you left it", () => {
  const r = room();
  const scope = { account: r.me, roomId: r.id, thread: "epic" };
  const drafts = createComposerDrafts();
  let ticks = 0;
  drafts.unsentChanges.subscribe(() => ticks++);
  const entry = drafts.entry(scope);
  const detach = entry.attachFocus(() => {});
  entry.edit("h");
  entry.edit("half a\nthought");
  const before = ticks;
  // The open thread's composer goes (you open another thread): the list reads the text again.
  detach();
  expect(ticks).toBe(before + 1);
  expect(drafts.unsent(r.me, r.id).get("epic")).toBe("half a thought");
  // A draft with no composer on screen (a forward, an app's prompt) is told on each change of its line.
  entry.edit("half a thought, more");
  expect(ticks).toBe(before + 2);
  expect(drafts.unsent(r.me, r.id).get("epic")).toBe("half a thought, more");
  // Back in the thread: its row hides the draft, and keys are quiet again.
  entry.attachFocus(() => {});
  const back = ticks;
  entry.edit("half a thought, more and more");
  expect(ticks).toBe(back);
  drafts.dispose();
});

test("an app's quotes are chips: sent before the typed text, put back when the room refuses the text, kept in storage", async () => {
  const h = harness();
  const quote = {
    label: "«o medo mais comum»",
    text: "Revisão · Post · §3\n> «o medo mais comum»",
  };
  h.entry.quote(quote);
  h.entry.quote(quote);
  h.entry.quote({ label: "«outro»", text: "> «outro»" });
  h.entry.removeQuote(1);
  expect(get(h.entry.state).quotes).toEqual([quote]);
  h.entry.edit("  trocaria por outra frase ");
  const failing = h.entry.submit();
  expect(get(h.entry.state).quotes).toEqual([]);
  h.reply.resolve({ ok: false, error: "blocked: secret" });
  await failing;
  expect(get(h.entry.state).quotes).toEqual([quote]);
  expect(get(h.entry.state).text).toBe("  trocaria por outra frase ");
  expect(h.commands[0]).toMatchObject({
    t: "msg",
    text: "Revisão · Post · §3\n> «o medo mais comum»\n\ntrocaria por outra frase",
  });
  // A quote alone is a message too.
  const alone = harness();
  alone.entry.quote(quote);
  const sent = alone.entry.submit();
  alone.reply.resolve({ ok: true });
  await sent;
  expect(alone.commands[0]).toMatchObject({ text: quote.text });
  alone.entry.sync(
    { ...room(), messages: [message(11, quote.text)] },
    alone.request,
    alone.upload,
  );
  expect(get(alone.entry.state).notice).toBe("sent");
  expect(get(alone.entry.state).quotes).toEqual([]);
  const storage = memoryStorage();
  const r = room();
  const scope = { account: r.me, roomId: r.id, thread: "main" };
  const first = createComposerDrafts(undefined, storageDrafts(storage));
  first.entry(scope).quote(quote);
  first.dispose();
  const again = createComposerDrafts(undefined, storageDrafts(storage));
  expect(get(again.entry(scope).state).quotes).toEqual([quote]);
  again.entry(scope).removeQuote(0);
  expect(storage.length).toBe(0);
  const store = storageDrafts(storage);
  storage.setItem(
    "vb:draft:bad",
    JSON.stringify({ text: "x", quotes: [quote, { label: 1 }, null, "no"] }),
  );
  expect(store.read("bad")?.quotes).toEqual([quote]);
  h.drafts.dispose();
  alone.drafts.dispose();
  again.dispose();
});
test("the drafts' storage keeps the newest MAX_STORED drafts and survives a storage that throws", () => {
  const storage = memoryStorage();
  let clock = 0;
  const store = storageDrafts(storage, () => ++clock);
  for (let i = 0; i < MAX_STORED + 3; i++)
    store.write(`k${i}`, { text: `t${i}` });
  expect(storage.length).toBe(MAX_STORED);
  expect(store.read("k0")).toBeUndefined();
  expect(store.read(`k${MAX_STORED + 2}`)?.text).toBe(`t${MAX_STORED + 2}`);
  const blocked = () => {
    throw new Error("blocked");
  };
  const broken = {
    get length(): number {
      return blocked();
    },
    key: blocked,
    getItem: blocked,
    setItem: blocked,
    removeItem: blocked,
    clear() {},
  } as unknown as Storage;
  const safe = storageDrafts(broken);
  expect(() => safe.write("k", { text: "x" })).not.toThrow();
  expect(safe.read("k")).toBeUndefined();
  expect(() => safe.remove("k")).not.toThrow();
});

test("# picks rooms (folded, capped) then open threads of this room, and writes their plain link", () => {
  const room = {
    id: "abcdef12",
    book: { title: "Sala", owner: "me@test" },
    epics: [
      { id: "e1", title: "Ágil", tasks: [] },
      { id: "e2", title: "Fechada", tasks: [], done: true },
    ],
  };
  const rooms = [
    { id: "abcdef12", title: "Sala", icon: 0 },
    { id: "zzzzzz99", title: "Projeto Ágil", icon: 3 },
  ];
  const origin = "https://chat.decocms.com";
  expect(roomPicks("a#ag", 4, rooms, room, origin)).toBeNull();
  expect(roomPicks("# x", 3, rooms, room, origin)).toBeNull();
  const picks = roomPicks("veja #ag", 8, rooms, room, origin)!;
  expect(picks.start).toBe(5);
  expect(picks.items.map((item) => item.url)).toEqual([
    `${origin}/b/zzzzzz99`,
    `${origin}/b/abcdef12?t=e1`,
  ]);
  expect(roomReference(picks.items[1]!)).toBe(`${origin}/b/abcdef12?t=e1`);
  expect(roomPicks("#", 1, rooms, room, origin)?.items).toHaveLength(3);
  expect(roomPicks("#nada", 5, rooms, room, origin)).toBeNull();
});

const applyMark = (text: string, edit: MarkEdit) => ({
  text: text.slice(0, edit.from) + edit.insert + text.slice(edit.to),
  selected: [edit.selectionStart, edit.selectionEnd],
});

test("a Markdown shortcut wraps the selection and keeps the words selected", () => {
  const text = "1. Preview\nStatus";
  const edit = toggleMark(text, 11, 17, "**");
  expect(applyMark(text, edit)).toEqual({
    text: "1. Preview\n**Status**",
    selected: [13, 19],
  });
});

test("a Markdown shortcut leaves the spaces at the ends of the selection outside", () => {
  expect(applyMark("say hi now", toggleMark("say hi now", 3, 7, "_"))).toEqual({
    text: "say _hi_ now",
    selected: [5, 7],
  });
});

test("a second Markdown shortcut removes the marks, inside or outside the selection", () => {
  expect(applyMark("a **b** c", toggleMark("a **b** c", 4, 5, "**"))).toEqual({
    text: "a b c",
    selected: [2, 3],
  });
  expect(applyMark("a ~~b~~ c", toggleMark("a ~~b~~ c", 2, 7, "~~"))).toEqual({
    text: "a b c",
    selected: [2, 3],
  });
});

test("a Markdown shortcut with no selection puts the caret between the marks", () => {
  expect(applyMark("x ", toggleMark("x ", 2, 2, "`"))).toEqual({
    text: "x ``",
    selected: [3, 3],
  });
});

test("Markdown shortcuts use Cmd on a Mac and Ctrl elsewhere", () => {
  const key = (key: string, patch: Partial<KeyboardEvent> = {}) => ({
    key,
    code: "",
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...patch,
  });
  const mark = (value: MarkdownMark) => ({
    kind: "mark" as const,
    mark: value,
  });
  expect(shortcutFor(key("b", { metaKey: true }), true)).toEqual(mark("**"));
  expect(shortcutFor(key("i", { metaKey: true }), true)).toEqual(mark("_"));
  expect(shortcutFor(key("u", { metaKey: true }), true)).toEqual(mark("__"));
  expect(shortcutFor(key("e", { metaKey: true }), true)).toEqual(mark("`"));
  expect(
    shortcutFor(key("X", { metaKey: true, shiftKey: true }), true),
  ).toEqual(mark("~~"));
  expect(
    shortcutFor(key("E", { metaKey: true, shiftKey: true }), true),
  ).toEqual({ kind: "codeBlock" });
  // ⇧9 is "(" on most layouts: the physical key counts.
  expect(
    shortcutFor(
      key("(", { code: "Digit9", metaKey: true, shiftKey: true }),
      true,
    ),
  ).toEqual({ kind: "quote" });
  expect(
    shortcutFor(key("K", { metaKey: true, shiftKey: true }), true),
  ).toEqual({ kind: "link" });
  // Ctrl+B and Ctrl+E move the caret on a Mac.
  expect(shortcutFor(key("b", { ctrlKey: true }), true)).toBeNull();
  expect(shortcutFor(key("b", { ctrlKey: true }), false)).toEqual(mark("**"));
  expect(shortcutFor(key("b", { metaKey: true }), false)).toBeNull();
  expect(shortcutFor(key("k", { metaKey: true }), true)).toBeNull();
  expect(shortcutFor(key("b"), true)).toBeNull();
});

test("italic does not take one underscore of an underline", () => {
  expect(applyMark("a __b__ c", toggleMark("a __b__ c", 4, 5, "_"))).toEqual({
    text: "a ___b___ c",
    selected: [5, 6],
  });
  expect(applyMark("a __b__ c", toggleMark("a __b__ c", 4, 5, "__"))).toEqual({
    text: "a b c",
    selected: [2, 3],
  });
});

test("a code block shortcut fences the selected lines, and a second press removes the fences", () => {
  const text = "antes\nlet x = 1\nlet y = 2\ndepois";
  const fenced = applyMark(text, toggleCodeBlock(text, 8, 20));
  expect(fenced.text).toBe("antes\n```\nlet x = 1\nlet y = 2\n```\ndepois");
  const [from, to] = fenced.selected;
  expect(fenced.text.slice(from, to)).toBe("let x = 1\nlet y = 2");
  expect(
    applyMark(fenced.text, toggleCodeBlock(fenced.text, from!, to!)).text,
  ).toBe(text);
  expect(applyMark("", toggleCodeBlock("", 0, 0))).toEqual({
    text: "```\n\n```",
    selected: [4, 4],
  });
});

test("a quote shortcut puts > on each selected line, and a second press removes it", () => {
  const text = "um\ndois\n\ntrês";
  const quoted = applyMark(text, toggleQuote(text, 1, text.length));
  expect(quoted.text).toBe("> um\n> dois\n>\n> três");
  expect(applyMark(quoted.text, toggleQuote(quoted.text, 0, 3)).text).toBe(
    "um\n> dois\n>\n> três",
  );
  expect(
    applyMark(quoted.text, toggleQuote(quoted.text, 0, quoted.text.length))
      .text,
  ).toBe("um\ndois\n\ntrês");
});

test("a URL pasted over selected text makes a Markdown link", () => {
  expect(
    applyMark(
      "veja o doc",
      linkEdit("veja o doc", 7, 10, " https://x.org/a ")!,
    ),
  ).toEqual({ text: "veja o [doc](https://x.org/a)", selected: [29, 29] });
  expect(linkEdit("veja", 0, 0, "https://x.org")).toBeNull();
  expect(linkEdit("veja", 0, 4, "não é url")).toBeNull();
  expect(linkEdit("https://a.org", 0, 13, "https://x.org")).toBeNull();
  expect(linkEdit("a\nb", 0, 3, "https://x.org")).toBeNull();
});

test("a link gets a name from its URL only", () => {
  expect(urlLabel("https://github.com/decocms/chat/pull/447")).toBe(
    "decocms/chat #447",
  );
  expect(
    urlLabel(
      "https://www.figma.com/design/AbC123xyz/Stone-Migration?node-id=1",
    ),
  ).toBe("Stone Migration (figma.com)");
  expect(
    urlLabel(
      "https://www.notion.so/deco/Plano-de-lancamento-0123456789abcdef0123456789abcdef",
    ),
  ).toBe("Plano de lancamento (notion.so)");
  expect(urlLabel("https://docs.google.com/document/d/1AbCdEf123/edit")).toBe(
    "Document (docs.google.com)",
  );
  expect(urlLabel("https://chat.decocms.com/b/f94aedb83899")).toBe(
    "chat.decocms.com",
  );
  expect(urlLabel("https://example.org/blog/meu_post.html")).toBe(
    "Meu post (example.org)",
  );
});

test("⌘⇧K turns a selected URL into a named link, and a second press turns it back", () => {
  const text = "veja https://github.com/decocms/chat/pull/447 hoje";
  const linked = applyMark(text, toggleLink(text, 5, 45)!);
  expect(linked.text).toBe(
    "veja [decocms/chat #447](https://github.com/decocms/chat/pull/447) hoje",
  );
  const [from, to] = linked.selected;
  // The name is selected: typing replaces it.
  expect(linked.text.slice(from, to)).toBe("decocms/chat #447");
  expect(applyMark(linked.text, toggleLink(linked.text, 5, 66)!).text).toBe(
    text,
  );
});

test("⌘⇧K on text waits for the URL, and does nothing on several lines", () => {
  expect(applyMark("o doc", toggleLink("o doc", 2, 5)!)).toEqual({
    text: "o [doc]()",
    selected: [8, 8],
  });
  expect(applyMark("", toggleLink("", 0, 0)!)).toEqual({
    text: "[]()",
    selected: [1, 1],
  });
  expect(toggleLink("a\nb", 0, 3)).toBeNull();
});

test("⌘⇧K takes an address with no https://, and a paste needs https:// or www.", () => {
  expect(
    applyMark("www.decocms.com", toggleLink("www.decocms.com", 0, 15)!),
  ).toEqual({
    text: "[decocms.com](https://www.decocms.com)",
    selected: [1, 12],
  });
  expect(asUrl("decocms.com/blog/meu-post")).toBe(
    "https://decocms.com/blog/meu-post",
  );
  expect(asUrl("www.decocms.com", false)).toBe("https://www.decocms.com");
  expect(asUrl("file.ts", false)).toBeNull();
  expect(asUrl("não é url")).toBeNull();
  expect(linkEdit("Deco", 0, 4, "www.decocms.com")!.insert).toBe(
    "[Deco](https://www.decocms.com)",
  );
  // A selected address is the URL, not the name: pasting over it is a normal paste.
  expect(linkEdit("www.decocms.com", 0, 15, "https://x.org")).toBeNull();
});
test("your Claudes in the room are picked by their full form @<you>-<name>, found by their name, once each, with their id", () => {
  const r = room();
  const picks = mentionPicks("@cla", 4, r, {}, [
    { email: r.me, name: "claude", sandbox: false, agent_id: "a_me" },
    { email: r.me, name: "claude-2", sandbox: false },
    { email: r.me, name: "claude-2", sandbox: false },
    { email: "you@test", name: "claude-3", sandbox: false },
  ]);
  expect(
    picks?.items.map((item) => [item.handle, item.label, item.agent_id]),
  ).toEqual([
    ["me-claude", "seu agent nesta sala", "a_me"],
    ["me-claude-2", "seu agent nesta sala", undefined],
  ]);
});

test("the field's shortcut hints write the keys as each computer does, and match what the keys do", () => {
  const mac = shortcutHints(true),
    pc = shortcutHints(false);
  expect(mac.map((hint) => hint.keys)).toEqual([
    "⌘B",
    "⌘I",
    "⌘U",
    "⌘⇧X",
    "⌘E",
    "⌘⇧K",
  ]);
  expect(pc.map((hint) => hint.keys)).toEqual([
    "Ctrl+B",
    "Ctrl+I",
    "Ctrl+U",
    "Ctrl+Shift+X",
    "Ctrl+E",
    "Ctrl+Shift+K",
  ]);
  // Each hint is a shortcut that the field really has.
  for (const hint of mac) {
    const shift = hint.keys.includes("⇧");
    const letter = hint.keys.at(-1)!.toLowerCase();
    const press = {
      key: letter,
      code: "",
      metaKey: true,
      ctrlKey: false,
      altKey: false,
      shiftKey: shift,
    };
    expect(shortcutFor(press, true)).not.toBeNull();
  }
});

test("an option click never erases what the person typed (Viktor #7074)", () => {
  expect(withChoice("", "", "Sim")).toBe("Sim");
  expect(withChoice("Sim", "Sim", "Não")).toBe("Não");
  expect(withChoice("Sim", "Sim", "Sim · Talvez")).toBe("Sim · Talvez");
  expect(withChoice("long text", "", "Sim")).toBe("Sim\n\nlong text");
  expect(withChoice("Sim\n\nlong text", "Sim", "Não")).toBe("Não\n\nlong text");
  expect(withChoice("Sim\n\nlong text", "Sim", "")).toBe("long text");
  expect(withChoice("Simone said", "Não", "Sim")).toBe("Sim\n\nSimone said");
  const h = harness(),
    q = message(20, "pick one", { kind: "agent", author: "me@test" });
  h.entry.sync({ ...room(), messages: [q] }, h.request, h.upload);
  h.entry.edit("a very long message I was typing");
  h.entry.reply(q, "Sim");
  expect(get(h.entry.state).text).toBe(
    "Sim\n\na very long message I was typing",
  );
  h.entry.reply(q, "Não");
  expect(get(h.entry.state).text).toBe(
    "Não\n\na very long message I was typing",
  );
  h.entry.reply(q, "");
  expect(get(h.entry.state).text).toBe("a very long message I was typing");
  expect(get(h.entry.state).replyId).toBe(20);
});

test("Enter sends on a computer and is a new line on a touch-only screen (Gimenes #7079)", () => {
  const enter = { key: "Enter", shiftKey: false, isComposing: false };
  expect(enterSends(enter, false)).toBe(true);
  expect(enterSends({ ...enter, shiftKey: true }, false)).toBe(false);
  expect(enterSends({ ...enter, isComposing: true }, false)).toBe(false);
  expect(enterSends(enter, true)).toBe(false);
  expect(enterSends({ ...enter, key: "a" }, false)).toBe(false);
  const media = (matches: string[]) => (query: string) =>
    matches.includes(query);
  // A phone: coarse, no fine pointer.
  expect(touchOnly(media(["(pointer: coarse)"]))).toBe(true);
  // A tablet with a trackpad, or a touch laptop: Enter still sends.
  expect(touchOnly(media(["(pointer: coarse)", "(any-pointer: fine)"]))).toBe(
    false,
  );
  expect(touchOnly(media(["(any-pointer: fine)"]))).toBe(false);
});
/** Drafts whose request answers each send with the next outcome (a deferred one when none is queued). */
function sendHarness(
  outcomes: (CommandOutcome | Error | "hang")[] = [],
  options: { storage?: Storage } = {},
) {
  const timer = clock(),
    drafts = createComposerDrafts(
      timer.api,
      undefined,
      options.storage ? storageOutbox(options.storage) : undefined,
    ),
    scope = { account: "me@test", roomId: "abc123", thread: "main" },
    entry = drafts.entry(scope),
    sent: Extract<RoomCommand, { t: "msg" }>[] = [],
    replies: ReturnType<typeof deferred<CommandOutcome>>[] = [];
  const request = (command: RoomCommand) => {
    if (command.t === "msg") sent.push(command);
    const next = outcomes.shift();
    if (next instanceof Error) return Promise.reject(next);
    if (next && next !== "hang") return Promise.resolve(next);
    const reply = deferred<CommandOutcome>();
    replies.push(reply);
    return reply.promise;
  };
  const upload = async () => meta();
  entry.sync(room(), request, upload);
  const echo = (...rows: Message[]) =>
    entry.sync({ ...room(), messages: rows }, request, upload);
  return { timer, drafts, scope, entry, sent, replies, request, upload, echo };
}
test("optimistic send: the box empties at once, the message waits in the outbox, and the room's copy (same client_id) replaces it", async () => {
  const h = sendHarness();
  h.entry.edit("post me");
  const pending = h.entry.submit();
  expect(get(h.entry.state).text).toBe("");
  const [item] = get(h.entry.outbox);
  expect(item).toMatchObject({
    text: "post me",
    status: "sending",
    thread: "main",
    baseline: 10,
  });
  expect(h.sent).toHaveLength(1);
  expect(h.sent[0].client_id).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  expect(item.clientId).toBe(h.sent[0].client_id!);
  h.replies[0].resolve({ ok: true });
  await pending;
  // Another person's row and another send of the same text are not its copy.
  h.echo(
    message(11, "post me", { author: "you@test" }),
    message(12, "post me", { client_id: "other-1234" }),
  );
  expect(get(h.entry.outbox)).toHaveLength(1);
  h.echo(message(13, "post me", { client_id: item.clientId }));
  expect(get(h.entry.outbox)).toEqual([]);
  expect(get(h.entry.state).notice).toBe("sent");
  expect(h.timer.jobs.size).toBe(0);
  expect(h.sent).toHaveLength(1);
});
test("a long text goes as a .md file (Cecilia): over the limit it is uploaded and sent with no text; up to the limit it is text", async () => {
  expect(MESSAGE_TEXT_LIMIT).toBe(4000);
  expect(goesAsFile("a".repeat(4000))).toBe(false);
  expect(goesAsFile("a".repeat(4001))).toBe(true);
  expect(LONG_MESSAGE_FILE).toBe("mensagem.md");
  const h = sendHarness([{ ok: true }, { ok: true }]);
  const uploads: { name: string; type: string; body: File }[] = [];
  const upload = async (input: { name: string; type: string; body: File }) => {
    uploads.push(input);
    return { ...meta("md01"), name: input.name, type: input.type };
  };
  h.entry.sync(room(), h.request, upload);
  // Up to the limit: plain text, no upload.
  const exact = "a".repeat(MESSAGE_TEXT_LIMIT);
  h.entry.edit(exact);
  await h.entry.submit({ fileName: "message.md" });
  expect(uploads).toHaveLength(0);
  expect(h.sent[0]).toMatchObject({ text: exact, files: [] });
  // Over the limit: the whole text in message.md, the message has the file and no text.
  const long = `# Notas\n\n${"b".repeat(MESSAGE_TEXT_LIMIT)}`;
  h.entry.edit(long);
  await h.entry.submit({ fileName: "message.md" });
  expect(uploads).toHaveLength(1);
  expect(uploads[0].name).toBe("message.md");
  expect(uploads[0].type).toBe("text/markdown");
  expect(await uploads[0].body.text()).toBe(long);
  expect(h.sent).toHaveLength(2);
  expect(h.sent[1]).toMatchObject({ text: "", files: ["md01"] });
  const state = get(h.entry.state);
  expect(state.text).toBe("");
  expect(state.error).toBe("");
  expect(get(h.entry.outbox).at(-1)).toMatchObject({
    text: "",
    files: [{ id: "md01", name: "message.md" }],
  });
  // The waits of the two sends for the room's copy; the upload's deadline is gone.
  expect(h.timer.jobs.size).toBe(2);
});
test("a long text whose upload fails stays in the box with the error, and is not sent", async () => {
  const h = sendHarness();
  h.entry.sync(room(), h.request, async () => {
    throw new Error("timeout");
  });
  const long = "c".repeat(MESSAGE_TEXT_LIMIT + 1);
  h.entry.edit(long);
  await h.entry.submit();
  expect(h.sent).toHaveLength(0);
  expect(get(h.entry.state)).toMatchObject({ text: long, error: "timeout" });
  expect(get(h.entry.outbox)).toEqual([]);
});
test("a long text that you change while its file uploads is not sent (the file holds the old text)", async () => {
  const h = sendHarness();
  const reply = deferred<UploadFileResult>();
  h.entry.sync(room(), h.request, () => reply.promise);
  h.entry.edit("d".repeat(MESSAGE_TEXT_LIMIT + 1));
  const pending = h.entry.submit();
  // A second Enter while it uploads does nothing.
  await h.entry.submit();
  h.entry.edit("short");
  reply.resolve(meta("md02"));
  await pending;
  expect(h.sent).toHaveLength(0);
  expect(get(h.entry.state).text).toBe("short");
});
test("sending: the thread you just sent in, with when, until the room's copy arrives; each change ticks", async () => {
  const h = sendHarness();
  let ticks = 0;
  h.drafts.sendingChanges.subscribe(() => ticks++);
  expect([...h.drafts.sending(h.scope.account, h.scope.roomId)]).toEqual([]);
  h.entry.edit("post me");
  // Typing is not a send: no tick.
  expect(ticks).toBe(1);
  const pending = h.entry.submit();
  expect(ticks).toBe(2);
  const [item] = get(h.entry.outbox);
  expect([...h.drafts.sending(h.scope.account, h.scope.roomId)]).toEqual([
    ["main", item.ts],
  ]);
  // The same Map while nothing changed.
  expect(h.drafts.sending(h.scope.account, h.scope.roomId)).toBe(
    h.drafts.sending(h.scope.account, h.scope.roomId),
  );
  expect([...h.drafts.sending("other@test", h.scope.roomId)]).toEqual([]);
  h.replies[0].resolve({ ok: true });
  await pending;
  const before = ticks;
  h.echo(message(11, "post me", { client_id: item.clientId }));
  expect(ticks).toBeGreaterThan(before);
  expect([...h.drafts.sending(h.scope.account, h.scope.roomId)]).toEqual([]);
});
test("the box never locks: a second message goes while the first is still sending", async () => {
  const h = sendHarness();
  h.entry.edit("um");
  void h.entry.submit();
  h.entry.edit("dois");
  void h.entry.submit();
  expect(h.sent.map((c) => c.text)).toEqual(["um", "dois"]);
  expect(h.sent[0].client_id).not.toBe(h.sent[1].client_id);
  expect(get(h.entry.outbox).map((item) => item.text)).toEqual(["um", "dois"]);
  h.drafts.dispose();
});
test("the room's copy that arrives before the room's answer: no duplicate, and the late answer changes nothing", async () => {
  const h = sendHarness();
  h.entry.edit("rápido");
  const pending = h.entry.submit();
  h.echo(message(11, "rápido", { client_id: h.sent[0].client_id }));
  expect(get(h.entry.outbox)).toEqual([]);
  h.entry.edit("next draft");
  h.replies[0].resolve({ ok: true });
  await pending;
  expect(get(h.entry.outbox)).toEqual([]);
  expect(get(h.entry.state).text).toBe("next draft");
  expect(h.timer.jobs.size).toBe(0);
  expect(h.sent).toHaveLength(1);
});
test("a failed send stays as Não enviada; Tentar de novo resends with the same client_id and the copy replaces it", async () => {
  for (const failure of [
    { ok: false as const, error: "timeout" },
    { ok: false as const, error: "disconnected" },
    { ok: false as const, error: "server error" },
    { ok: false as const, error: "offline" },
    new Error("network"),
  ]) {
    const h = sendHarness([failure]);
    h.entry.edit("de novo");
    await h.entry.submit();
    const [failed] = get(h.entry.outbox);
    expect(failed.status).toBe("failed");
    expect(failed.error).toBe(
      failure instanceof Error ? "network" : failure.error,
    );
    // The box stays empty: the message is in the thread, not back in the composer.
    expect(get(h.entry.state).text).toBe("");
    h.entry.retry(failed.clientId);
    expect(get(h.entry.outbox)[0].status).toBe("sending");
    expect(h.sent).toHaveLength(2);
    expect(h.sent[1].client_id).toBe(h.sent[0].client_id);
    expect(h.sent[1].text).toBe("de novo");
    h.replies[0].resolve({ ok: true });
    await flush();
    h.echo(message(11, "de novo", { client_id: failed.clientId }));
    expect(get(h.entry.outbox)).toEqual([]);
    h.drafts.dispose();
  }
});
test("an ok answer without the room's copy in time is Não enviada (unclear); its retry is the same send", async () => {
  const h = sendHarness([{ ok: true }, { ok: true }]);
  h.entry.edit("espera");
  await h.entry.submit();
  expect(get(h.entry.outbox)[0].status).toBe("sending");
  h.timer.fire();
  const [item] = get(h.entry.outbox);
  expect(item).toMatchObject({ status: "failed", error: "unconfirmed" });
  h.entry.retry(item.clientId);
  await flush();
  expect(h.sent[1].client_id).toBe(h.sent[0].client_id);
  // The room had it all along: its copy (older than the newest row) settles the retry.
  h.echo(message(9, "espera", { client_id: item.clientId }), message(10, "x"));
  expect(get(h.entry.outbox)).toEqual([]);
  h.drafts.dispose();
});
test("Apagar removes a failed message from this device only; a message that is sending cannot be removed", async () => {
  const h = sendHarness([{ ok: false, error: "timeout" }]);
  h.entry.edit("apaga");
  await h.entry.submit();
  h.entry.edit("vai");
  void h.entry.submit();
  const [failed, sending] = get(h.entry.outbox);
  h.entry.discard(sending.clientId);
  expect(get(h.entry.outbox)).toHaveLength(2);
  h.entry.discard(failed.clientId);
  expect(get(h.entry.outbox).map((item) => item.text)).toEqual(["vai"]);
  expect(h.sent).toHaveLength(2);
  h.drafts.dispose();
});
test("a text the room refuses for good goes back to an empty box with its error; with a new draft there it stays as Não enviada", async () => {
  for (const error of [
    "invalid command",
    "empty message",
    "unknown thread",
    "blocked: secret",
  ]) {
    const h = sendHarness([{ ok: false, error }]);
    h.entry.edit("retain");
    await h.entry.submit();
    expect(get(h.entry.outbox)).toEqual([]);
    expect(get(h.entry.state).text).toBe("retain");
    expect(get(h.entry.state).error).toBe(error);
    h.drafts.dispose();
  }
  const h = sendHarness();
  h.entry.edit("blocked text");
  const pending = h.entry.submit();
  h.entry.edit("new draft");
  h.replies[0].resolve({ ok: false, error: "blocked: secret" });
  await pending;
  expect(get(h.entry.state).text).toBe("new draft");
  expect(get(h.entry.outbox)[0]).toMatchObject({
    text: "blocked text",
    status: "failed",
    error: "blocked: secret",
  });
  h.drafts.dispose();
});
test("an idempotency conflict is retried under a new client_id (the room stored nothing under the old one)", async () => {
  const h = sendHarness([{ ok: false, error: "idempotency conflict" }]);
  h.entry.edit("oi");
  await h.entry.submit();
  const [item] = get(h.entry.outbox);
  expect(item.status).toBe("failed");
  h.entry.retry(item.clientId);
  expect(h.sent[1].client_id).not.toBe(h.sent[0].client_id);
  expect(get(h.entry.outbox)[0].clientId).toBe(h.sent[1].client_id!);
  h.drafts.dispose();
});
test("the outbox survives a reload: sending messages go once more when the room is live, failed ones wait for a retry by hand", async () => {
  const storage = memoryStorage();
  const before = sendHarness(
    ["hang", { ok: false, error: "idempotency conflict" }],
    {
      storage,
    },
  );
  before.entry.edit("a caminho");
  void before.entry.submit();
  before.entry.edit("falhou");
  await before.entry.submit();
  const ids = before.sent.map((c) => c.client_id);
  // The page goes away (a reload): what was in the outbox stays in the browser.
  before.drafts.dispose();
  const after = sendHarness([], { storage });
  expect(
    get(after.entry.outbox).map((item) => [item.text, item.status]),
  ).toEqual([
    ["a caminho", "sending"],
    ["falhou", "failed"],
  ]);
  // The copy from IndexedDB first: nothing goes yet.
  after.entry.sync(room(), after.request, after.upload, false);
  expect(after.sent).toHaveLength(0);
  // Live: the one that was sending goes again, with its client_id; the failed one does not.
  after.entry.sync(room(), after.request, after.upload, true);
  expect(after.sent.map((c) => [c.text, c.client_id])).toEqual([
    ["a caminho", ids[0]],
  ]);
  // A reconnect does not send it a second time while it is on its way.
  after.entry.sync(room(), after.request, after.upload, false);
  after.entry.sync(room(), after.request, after.upload, true);
  expect(after.sent).toHaveLength(1);
  after.echo(message(11, "a caminho", { client_id: ids[0] }));
  expect(get(after.entry.outbox).map((item) => item.text)).toEqual(["falhou"]);
  after.drafts.dispose();
  // Reloaded during its one automatic retry: it is a failure to retry by hand, not a second automatic send.
  const again = sendHarness([], { storage });
  expect(get(again.entry.outbox).map((item) => item.text)).toEqual(["falhou"]);
  again.drafts.dispose();
  const stuck = memoryStorage();
  storageOutbox(stuck).write(JSON.stringify(["me@test", "abc123", "main"]), [
    {
      clientId: "stuck-1234",
      thread: "main",
      text: "presa",
      files: [],
      ts: 1,
      baseline: 10,
      status: "sending",
      retried: true,
    },
  ]);
  const last = sendHarness([], { storage: stuck });
  expect(get(last.entry.outbox)[0]).toMatchObject({
    status: "failed",
    error: "unconfirmed",
  });
  last.entry.sync(room(), last.request, last.upload, true);
  expect(last.sent).toHaveLength(0);
  last.drafts.dispose();
});
test("a reload confirms a send whose copy is only in the room origins", () => {
  const storage = memoryStorage();
  const scopeKey = JSON.stringify(["me@test", "abc123", "main"]);
  const clientId = "origin-1234";
  storageOutbox(storage).write(scopeKey, [
    {
      clientId,
      thread: "main",
      text: "texto inteiro da mensagem",
      files: [],
      ts: 1,
      baseline: 10,
      status: "sending",
      retried: true,
    },
  ]);
  const h = sendHarness([], { storage });
  const copy = message(11, "texto inteiro…", {
    client_id: clientId,
    cut: true,
  });
  h.entry.sync(
    {
      ...room(),
      origins: [
        { ...copy, author: "you@test" },
        { ...copy, kind: "agent" },
        message(12, "texto inteiro da mensagem"),
      ],
    },
    h.request,
    h.upload,
    true,
  );
  expect(get(h.entry.outbox)).toHaveLength(1);

  h.entry.sync({ ...room(), origins: [copy] }, h.request, h.upload, true);
  expect(get(h.entry.outbox)).toEqual([]);
  expect(storageOutbox(storage).read(scopeKey)).toEqual([]);
  expect(get(h.entry.state).notice).toBe("sent");
  expect(h.sent).toHaveLength(0);
  h.drafts.dispose();
});
test("a send that failed on the connection goes once more when the room is live again", async () => {
  const h = sendHarness([{ ok: false, error: "offline" }, "hang"]);
  h.entry.sync(room(), h.request, h.upload, true);
  h.entry.edit("sem rede");
  await h.entry.submit();
  expect(get(h.entry.outbox)[0].status).toBe("failed");
  h.entry.sync(room(), h.request, h.upload, false);
  h.entry.sync(room(), h.request, h.upload, true);
  expect(h.sent).toHaveLength(2);
  expect(h.sent[1].client_id).toBe(h.sent[0].client_id);
  expect(get(h.entry.outbox)[0]).toMatchObject({
    status: "sending",
    retried: true,
  });
  h.drafts.dispose();
});
test("a failure on the connection while you were in another thread gets its retry when you come back to its thread", async () => {
  const h = sendHarness([{ ok: false, error: "disconnected" }, "hang"]);
  h.entry.sync(room(), h.request, h.upload, true);
  const detach = h.entry.attachFocus(() => {});
  h.entry.edit("fora");
  await h.entry.submit();
  expect(get(h.entry.outbox)[0].status).toBe("failed");
  // You leave the thread (its composer unmounts), then come back while the room is live.
  detach();
  h.entry.attachFocus(() => {});
  h.entry.sync(room(), h.request, h.upload, true);
  expect(h.sent).toHaveLength(2);
  expect(h.sent[1].client_id).toBe(h.sent[0].client_id);
  h.drafts.dispose();
});
test("typing: typing.start at most once per TYPING_REFRESH_MS, typing.end on stop or an empty box, none when it is old", () => {
  let now = 1000;
  const sent: RoomCommand[] = [];
  const timers: (() => void)[] = [];
  const sender = createTypingSender(
    "main",
    (c) => sent.push(c),
    () => now,
    (fn) => timers.push(fn),
    () => (timers.length = 0),
  );
  sender.edit("o");
  sender.edit("oi");
  now += TYPING_REFRESH_MS - 1;
  sender.edit("oi ");
  expect(sent.map((c) => c.t)).toEqual(["typing.start"]);
  now += 1;
  sender.edit("oi t");
  expect(sent.map((c) => c.t)).toEqual(["typing.start", "typing.start"]);
  sender.edit("  ");
  sender.stop();
  expect(sent.map((c) => c.t)).toEqual([
    "typing.start",
    "typing.start",
    "typing.end",
  ]);
  expect(sent.at(-1)).toEqual({ t: "typing.end", thread: "main" });
  // Typed, then quiet for 10 s: the others forgot it, so a blur sends nothing.
  now += TYPING_QUIET_MS;
  sender.edit("x");
  now += 10_000;
  sender.stop();
  expect(sent.filter((c) => c.t === "typing.end")).toHaveLength(1);
});
test("typing: a start right after a typing.end waits for the others' quiet time, and a stop cancels it", () => {
  let now = 1000;
  const sent: RoomCommand[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  const sender = createTypingSender(
    "main",
    (c) => sent.push(c),
    () => now,
    (fn, ms) => timers.push({ fn, ms }),
    () => (timers.length = 0),
  );
  sender.edit("a");
  sender.stop(); // a blur (the emoji button)
  now += 500;
  sender.edit("a🙂");
  sender.edit("a🙂 b");
  expect(sent.map((c) => c.t)).toEqual(["typing.start", "typing.end"]);
  expect(timers.map((t) => t.ms)).toEqual([TYPING_QUIET_MS - 500]);
  now += TYPING_QUIET_MS - 500;
  timers.shift()!.fn();
  expect(sent.map((c) => c.t)).toEqual([
    "typing.start",
    "typing.end",
    "typing.start",
  ]);
  // A start that still waits goes nowhere after a stop.
  sender.stop();
  now += 100;
  sender.edit("c");
  expect(timers).toHaveLength(1);
  sender.stop();
  expect(timers).toHaveLength(0);
  expect(sent.map((c) => c.t)).toEqual([
    "typing.start",
    "typing.end",
    "typing.start",
    "typing.end",
  ]);
});
test("typing: the line names one or two people, else says several", () => {
  const t = (text: string, vars?: Record<string, string | number>) =>
    text.replace(/\{(\w+)\}/g, (_, key: string) => String(vars?.[key]));
  expect(typingLine([], t)).toBe("");
  expect(typingLine(["Ana"], t)).toBe("Ana está digitando…");
  expect(typingLine(["Ana", "Bruno"], t)).toBe("Ana e Bruno estão digitando…");
  expect(typingLine(["Ana", "Bruno", "Caio"], t)).toBe(
    "Várias pessoas estão digitando…",
  );
});
test("mentionRank is one rule for every client: exact, handle start, name word, email start, then anywhere", () => {
  // A person whose display name is only the first name: the surname is only in the handle.
  const jdoe = { handle: "janedoe", label: "Jane", email: "jane@example.com" };
  expect(mentionRank("janedoe", jdoe)).toBe(0);
  expect(mentionRank("jan", jdoe)).toBe(1);
  expect(mentionRank("do", jdoe)).toBe(4);
  expect(mentionRank("doe", jdoe)).toBe(4);
  expect(mentionRank("DOE", jdoe)).toBe(4);
  expect(mentionRank("example", jdoe)).toBeNull(); // the email's domain never counts
  // One typed character matches only at a start: `@d` does not list everyone with a "d" in them.
  expect(mentionRank("d", jdoe)).toBeNull();
  expect(mentionRank("j", jdoe)).toBe(1);
  // Accents and case never count, in the name or in what is typed.
  const joao = {
    handle: "jsilva",
    label: "João Silva",
    email: "js@example.com",
  };
  expect(mentionRank("joao", joao)).toBe(2);
  expect(mentionRank("JOÃO", joao)).toBe(2);
  expect(mentionRank("silva", joao)).toBe(2);
  expect(mentionRank("jsi", joao)).toBe(1);
  expect(mentionRank("ilva", joao)).toBe(4);
  // The email before the @ counts at its start and at a word of it.
  const mary = { handle: "mary", label: "Mary", email: "m.smith@example.com" };
  expect(mentionRank("smi", mary)).toBe(3);
  // An agent by its full form, a word of it or its own name.
  const agent = {
    handle: "janedoe-claude",
    label: "Jane · claude",
    email: "jane@example.com",
    name: "claude",
  };
  expect(mentionRank("claude", agent)).toBe(2);
  expect(mentionRank("janedoeclaude", agent)).toBe(0);
  expect(mentionRank("doecl", agent)).toBe(4);
  // @room, and its Portuguese words.
  const room = { handle: "room", label: "todos na sala", email: "" };
  expect(mentionRank("room", room)).toBe(0);
  expect(mentionRank("sala", room)).toBe(2);
  expect(mentionRank("todos", room)).toBe(2);
});
test("mentionRank: the cases each client's port copies", () => {
  // [typed, row, rank]. The desktop, iOS and Android tests repeat these rows.
  const jdoe = { handle: "janedoe", label: "Jane", email: "jane@example.com" };
  const carlos = { handle: "carlos", label: "Carlos", email: "c@example.com" };
  const joao = {
    handle: "jsilva",
    label: "João Silva",
    email: "js@example.com",
  };
  const soren = {
    handle: "soren",
    label: "Søren Ørsted",
    email: "so@example.com",
  };
  const cases: [string, typeof jdoe, number | null][] = [
    // `.`, `_` and `-` do not count toward the two characters of a substring match.
    ["a-", carlos, null],
    ["j.", jdoe, 1],
    ["o.", jdoe, null],
    ["oe", jdoe, 4],
    // Nothing typed ranks every row 0; typed text that folds to nothing matches no row.
    ["", jdoe, 0],
    ["李", jdoe, null],
    ["ø", soren, null],
    // A name typed in NFD (a + combining tilde) is the same as NFC.
    ["joa\u0303o", joao, 2],
    // `ø` is dropped from the name and from what is typed, and starts a word ("rsted", "ren").
    ["orsted", soren, null],
    ["rsted", soren, 2],
    ["ørsted", soren, 2],
    ["ren", soren, 2],
  ];
  for (const [typed, row, rank] of cases)
    expect([typed, mentionRank(typed, row)]).toEqual([typed, rank]);
});
test("the @ list finds a piece of a handle and puts the start of a handle first", () => {
  const r: Room = {
    ...room(),
    // kim first: `@vik` must sort vik (a handle start) above kim (a piece inside the handle).
    members: [
      "me@test",
      "kim@example.com",
      "vik@example.com",
      "jane@example.com",
    ],
    names: {
      "vik@example.com": "Vik",
      "jane@example.com": "Jane",
      "kim@example.com": "Kim",
    },
    handles: {
      "vik@example.com": "vikroe",
      "jane@example.com": "janedoe",
      "kim@example.com": "kimvik",
    },
  };
  const handles = (
    typed: string,
    colleagues: Parameters<typeof mentionPicks>[5] = [],
  ) =>
    mentionPicks(typed, typed.length, r, {}, [], colleagues)?.items.map(
      (item) => item.handle,
    );
  expect(handles("@ed")).toEqual(["janedoe"]);
  expect(handles("@doe")).toEqual(["janedoe"]);
  // The start of a handle before a piece inside another one, whatever the room's order.
  expect(handles("@vik")).toEqual(["vikroe", "kimvik"]);
  // One character: only starts.
  expect(handles("@k")).toEqual(["kimvik"]);
  // A colleague outside the room is found by a piece of their @handle too, and inserts it.
  const outside = [
    { email: "ann@example.com", name: "Ann", handle: "annsmith" },
  ];
  expect(handles("@smith", outside)).toEqual(["annsmith"]);
  // Best match first across both lists: the start of a handle outside the room comes before a piece of one inside
  // it, and a tie keeps the room's people first.
  const vikram = [
    { email: "vikram@example.com", name: "Vikram", handle: "vikram" },
  ];
  expect(handles("@vik", vikram)).toEqual(["vikroe", "vikram", "kimvik"]);
  // A tie keeps the room's order (kim before vik): both handles have "ik" inside.
  expect(handles("@ik")).toEqual(["kimvik", "vikroe"]);
  // `@a-` is one character: only starts, so no one with an "a" inside.
  expect(handles("@k-")).toEqual(["kimvik"]);
  // Text that folds to nothing lists no one (not everyone).
  expect(handles("@李", vikram)).toEqual([]);
  // Nothing typed: the room's people in the room's order, then @room; no colleague outside the room.
  expect(handles("@", vikram)).toEqual(["kimvik", "vikroe", "janedoe", "room"]);
  // The list shows the first 8 rows of that order.
  const crowd = Array.from({ length: 10 }, (_, i) => `p${i}@example.com`);
  const big: Room = { ...r, members: ["me@test", ...crowd], handles: {} };
  const crowded = mentionPicks("@", 1, big)?.items.map((item) => item.handle);
  expect(crowded).toEqual(
    crowd.slice(0, 8).map((email) => email.split("@")[0]),
  );
  // Your agent and another person's agent rank with the colleagues outside the room: the other person's agent
  // never ranks above yours (both 2, the name "claude"), and a colleague whose handle starts with the text (1) comes
  // first.
  const agents = [
    { email: "jane@example.com", name: "claude", agent_id: "a_jane" },
    { email: r.me, name: "claude", agent_id: "a_me" },
  ];
  const claudia = [
    { email: "claudia@example.com", name: "Claudia", handle: "claudia" },
  ];
  expect(
    mentionPicks("@clau", 5, r, {}, agents, claudia)?.items.map(
      (item) => item.handle,
    ),
  ).toEqual(["claudia", "me-claude", "janedoe-claude"]);
});

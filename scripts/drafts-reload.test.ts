// What a reload finds (composer/drafts.ts): each send and each letter is in the browser's storage before the call that
// made it ends. A page that goes in the same tick (a reload, a crash, the phone that ends the app) loses nothing. These
// tests do not wait between the act and the reload: a copy written by an effect, a flush or a timer fails here.
import { expect, test } from "bun:test";
import { get } from "svelte/store";
import type { Room } from "../shared/room";
import type { RoomCommand } from "../shared/schemas";
import { createComposerDrafts } from "../web/features/composer/drafts";
import { storageOutbox } from "../web/features/composer/outbox";
import { storageDrafts } from "../web/features/composer/draftStore";

const ME = "ana@x.test",
  SCOPE = { account: ME, roomId: "r1", thread: "main" };
const room = {
  id: "r1",
  me: ME,
  members: [ME],
  messages: [],
  origins: [],
  epics: [],
  files: [],
  book: { title: "Sala" },
} as unknown as Room;
const still = { now: () => 0, schedule: () => 0, cancel() {} };

/** The browser's storage: all that a reload keeps. */
function memory() {
  const kept = new Map<string, string>();
  return {
    get length() {
      return kept.size;
    },
    key: (index: number) => [...kept.keys()][index] ?? null,
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
    clear: () => kept.clear(),
  } as Storage;
}
/** One life of the page over that storage. It is not disposed: a page that goes does not say goodbye. */
function page(
  storage: Storage,
  answer: () => Promise<{ ok: true } | { ok: false; error: string }> = () =>
    new Promise(() => {}),
) {
  const commands: Extract<RoomCommand, { t: "msg" }>[] = [];
  const entry = createComposerDrafts(
    still,
    storageDrafts(storage),
    storageOutbox(storage),
  ).entry(SCOPE);
  return {
    entry,
    commands,
    connect: (now: Room = room) =>
      entry.sync(
        now,
        (command) => {
          commands.push(command as (typeof commands)[number]);
          return answer();
        },
        async () => {
          throw new Error("no upload");
        },
        true,
      ),
  };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a send survives a reload in the same tick, and goes once more with the same client_id", async () => {
  const storage = memory();
  const before = page(storage);
  before.connect();
  before.entry.edit("oi, tudo bem?");
  void before.entry.submit();
  // The reload, with no wait.
  const after = page(storage);
  const [kept, ...more] = get(after.entry.outbox);
  expect(more).toEqual([]);
  expect(kept).toMatchObject({ text: "oi, tudo bem?", status: "sending" });
  // The box is empty: the text is in the thread, not in both places.
  expect(get(after.entry.state).text).toBe("");
  after.connect();
  await settle();
  expect(before.commands).toHaveLength(1);
  expect(after.commands).toHaveLength(1);
  expect(after.commands[0]).toMatchObject({
    text: "oi, tudo bem?",
    client_id: kept!.clientId,
  });
  expect(before.commands[0]!.client_id).toBe(kept!.clientId);
});

test("two sends in one tick are both kept, in order", () => {
  const storage = memory();
  const before = page(storage);
  before.connect();
  before.entry.edit("um");
  void before.entry.submit();
  before.entry.edit("dois");
  void before.entry.submit();
  expect(get(page(storage).entry.outbox).map((item) => item.text)).toEqual([
    "um",
    "dois",
  ]);
});

test("a second reload does not send again: the message asks for a retry by hand", () => {
  const storage = memory();
  const first = page(storage);
  first.connect();
  first.entry.edit("oi");
  void first.entry.submit();
  page(storage).connect();
  const third = page(storage);
  expect(get(third.entry.outbox)).toMatchObject([
    { text: "oi", status: "failed", error: "unconfirmed" },
  ]);
  third.connect();
  expect(third.commands).toEqual([]);
});

test("a send that you deleted does not come back", async () => {
  const storage = memory();
  const before = page(storage, async () => ({ ok: false, error: "forbidden" }));
  before.connect();
  before.entry.edit("oi");
  await before.entry.submit();
  await settle();
  const [failed] = get(before.entry.outbox);
  expect(failed).toMatchObject({ status: "failed", error: "forbidden" });
  before.entry.discard(failed!.clientId);
  expect(get(page(storage).entry.outbox)).toEqual([]);
});

test("a letter typed in the same tick is in the box after the reload", () => {
  const storage = memory();
  const before = page(storage);
  before.connect();
  before.entry.edit("o");
  before.entry.edit("oi");
  expect(get(page(storage).entry.state).text).toBe("oi");
  before.entry.edit("");
  expect(get(page(storage).entry.state).text).toBe("");
});

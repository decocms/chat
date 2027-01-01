// The line under a reply that you send in the triage (TriageFocus, R): it says "enviando…", or "Não enviada" with
// "Tentar de novo" and "Apagar". It stays, empty, under the thread's copy, so no row moves when the reply lands. The
// same in a real browser, with the clicks: scripts/triage-reply-browser.ts.
//   bun test scripts/triage-reply-line.test.ts
import { expect, test } from "bun:test";
import { get } from "svelte/store";
import type { RoomCommand } from "../shared/commands";
import type { Room } from "../shared/room";
import type { ChatMessage } from "../web/app/chatTypes";
import { createComposerDrafts } from "../web/features/composer/drafts";
import { withOutbox, type OutboxItem } from "../web/features/composer/outbox";
import {
  hasReplyLine,
  retryReply,
  sentReplies,
} from "../web/features/smart-inbox/triageReply";

const ME = "me@example.test";
const item = (
  clientId: string,
  status: OutboxItem["status"] = "sending",
): OutboxItem => ({
  clientId,
  thread: "t1",
  text: "Pode seguir.",
  files: [],
  ts: 1000,
  baseline: 1,
  status,
});
const stored = (id: number, author: string, client_id?: string) =>
  ({
    id,
    author,
    thread: "t1",
    text: "Pode seguir.",
    ts: 1000,
    kind: null,
    client_id,
  }) as ChatMessage;
/** The ids of the rows that have the line, as the triage draws them. */
const lines = (
  list: readonly ChatMessage[],
  outbox: readonly OutboxItem[],
  sent: readonly string[],
) => withOutbox(list, outbox, ME).map((message) => hasReplyLine(message, sent));

test("a reply on its way and a refused one have the line", () => {
  const thread = [stored(1, "bia@example.test")];
  for (const status of ["sending", "failed"] as const) {
    const outbox = [item("c1", status)];
    expect(lines(thread, outbox, sentReplies([], outbox))).toEqual([
      false,
      true,
    ]);
  }
});

test("the thread's copy keeps the line of the reply that it replaces", () => {
  const sent = sentReplies([], [item("c1")]);
  expect(lines([stored(2, ME, "c1")], [], sentReplies(sent, []))).toEqual([
    true,
  ]);
});

test("messages that were not sent here have no line", () => {
  const sent = sentReplies([], [item("c1")]);
  expect(
    lines([stored(1, ME, "older"), stored(2, "bia@example.test")], [], sent),
  ).toEqual([false, false]);
});

test("a retry keeps its id; the list changes only for a new reply", () => {
  const sent = sentReplies([], [item("c1", "failed")]);
  expect(sentReplies(sent, [item("c1")])).toBe(sent);
  expect(sentReplies(sent, [item("c1"), item("c2")])).toEqual(["c1", "c2"]);
});

test("a retry goes, once and with the same id, after the phone's reply field closed", async () => {
  const room = {
    id: "r1",
    me: ME,
    members: [ME],
    messages: [],
    epics: [{ id: "t1", title: "Preço", tasks: [] }],
  } as unknown as Room;
  const sends: string[] = [];
  const request = async (command: RoomCommand) => {
    if (command.t === "msg") sends.push(command.client_id ?? "");
    return { ok: false as const, error: "forbidden" };
  };
  const upload = () => Promise.reject(new Error("offline"));
  const drafts = createComposerDrafts();
  const entry = drafts.entry({ account: ME, roomId: "r1", thread: "t1" });
  const close = entry.attachFocus(() => {});
  entry.sync(room, request, upload);
  entry.edit("Pode seguir.");
  await entry.submit();
  close();
  await Bun.sleep(0);
  const [refused] = get(entry.outbox);
  expect(refused?.status).toBe("failed");

  retryReply(entry, { room, upload }, request, refused!.clientId);
  await Bun.sleep(0);
  expect(sends).toEqual([refused!.clientId, refused!.clientId]);
  drafts.dispose();
});

// Refs plan, item 6 (revision 10): the replica keeps no names of who another person's private ask mentions.
import { expect, test } from "bun:test";
import { savedRoom } from "../shared/replica/storage";
import type { Message, Room } from "../shared/room";

test("the replica strips refs.people from another person's private ask and its reply", () => {
  const refs = {
    people: [{ email: "c@x", start: 0, end: 2 }],
    agents: [],
    unresolved: [],
  };
  const msg = (
    id: number,
    author: string,
    text: string,
    extra: Partial<Message> = {},
  ) =>
    ({ id, thread: "main", author, ts: id, text, refs, ...extra }) as Message;
  const room = {
    me: "a@x",
    typing: {},
    messages: [
      msg(1, "b@x", "❓ Seu Claude pergunta: posso?", { kind: "agent" }),
      msg(2, "b@x", "@c sim", { reply_to: 1 }),
      msg(3, "b@x", "@c oi"),
    ],
  } as unknown as Room;
  const saved = savedRoom(room).messages;
  expect(saved.map((m) => m.refs?.people.length)).toEqual([0, 0, 1]);
});

test("another person's private ask is saved flat: no mention link (a uid) is left in it, others keep theirs", () => {
  const link = "[@c](https://chat.decocms.com/u/0123456789abcdef0123456789)";
  const room = {
    me: "a@x",
    typing: {},
    messages: [
      {
        id: 1,
        thread: "main",
        author: "b@x",
        ts: 1,
        kind: "agent",
        text: `❓ Seu Claude pergunta: ${link}?`,
      },
      {
        id: 2,
        thread: "main",
        author: "b@x",
        ts: 2,
        reply_to: 1,
        text: `${link} sim`,
      },
      { id: 3, thread: "main", author: "b@x", ts: 3, text: `${link} oi` },
    ],
  } as unknown as Room;
  const saved = savedRoom(room).messages.map((m) => m.text);
  expect(saved).toEqual([
    "❓ Seu Claude pergunta: @c?",
    "@c sim",
    `${link} oi`,
  ]);
});

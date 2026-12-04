// shared/replica/reduce.ts msgEdit (mentions-as-links plan, PR 1 fix): an edit without `edited` keeps the mark.
import { expect, test } from "bun:test";
import { reduceRoom } from "../shared/replica/reduce";
import type { Room } from "../shared/room";

const room = (edited?: number) =>
  ({
    me: "a@x",
    typing: {},
    messages: [
      {
        id: 1,
        thread: "main",
        author: "a@x",
        ts: 1,
        text: "old",
        ...(edited ? { edited } : {}),
      },
    ],
  }) as unknown as Room;

test("msgEdit patches edited only when the event has it", () => {
  const kept = reduceRoom(room(5), {
    t: "msgEdit",
    id: 1,
    text: "new",
  } as never);
  expect(kept.messages[0]).toMatchObject({ text: "new", edited: 5 });
  const silent = reduceRoom(room(), {
    t: "msgEdit",
    id: 1,
    text: "new",
    silent: true,
  } as never);
  expect(silent.messages[0]!.edited).toBeUndefined();
  const marked = reduceRoom(room(), {
    t: "msgEdit",
    id: 1,
    text: "new",
    edited: 9,
  } as never);
  expect(marked.messages[0]).toMatchObject({ text: "new", edited: 9 });
});

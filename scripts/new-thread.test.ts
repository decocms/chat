// "Nova thread" on the Inbox's + (web/features/app-navigation/newThread.ts; Viktor, deco.chat b1e9be13fb69 msg 4690):
// the rooms it offers (yours, the one you opened last first). The commands are in new-thread-launcher.test.ts.
import { describe, expect, test } from "bun:test";
import type { MeResult } from "../shared/schemas";
import { threadRooms } from "../web/features/app-navigation/newThread";

const book = (
  id: string,
  title: string,
  extra: Partial<MeResult["books"][number]> = {},
) =>
  ({
    id,
    title,
    folder: null,
    dm: null,
    updated_at: 0,
    created_at: 0,
    opened_at: null,
    ...extra,
  }) as unknown as MeResult["books"][number];

describe("threadRooms", () => {
  test("your rooms only, the one opened last first", () => {
    const rooms = threadRooms([
      book("aaaaaaaaaaaa", "Produto", { opened_at: 100 }),
      book("bbbbbbbbbbbb", "Deploy", { opened_at: 300 }),
      book("cccccccccccc", "Nunca aberta", { updated_at: 50 }),
      book("dddddddddddd", "Ana", { dm: 1, opened_at: 900 }),
      book("eeeeeeeeeeee", "Grupo", { group: 1, opened_at: 800 }),
      book("si0123456789abcdef0123", "Inbox", { opened_at: 1000 }),
    ]);
    expect(rooms.map((room) => room.title)).toEqual([
      "Deploy",
      "Produto",
      "Nunca aberta",
    ]);
  });
});

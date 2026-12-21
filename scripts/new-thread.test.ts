// "Nova thread" on the Inbox's + (web/features/app-navigation/newThread.ts; Viktor, deco.chat b1e9be13fb69 msg 4690):
// the rooms it offers (yours, the one you opened last first) and the two room commands it sends (the thread, then
// its first message in it), over the content API.
import { describe, expect, test } from "bun:test";
import type { RoomCommand } from "../shared/commands";
import type { MeResult } from "../shared/schemas";
import {
  startThread,
  threadRooms,
} from "../web/features/app-navigation/newThread";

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

describe("startThread", () => {
  const fake = (refuse?: RoomCommand["t"]) => {
    const sent: { room: string; command: RoomCommand }[] = [];
    return {
      sent,
      rpc: {
        call: (async (
          _method: "room.command",
          params: { room: string; command: RoomCommand },
        ) => {
          sent.push(params);
          return params.command.t === refuse
            ? { ok: false, error: { code: -32000, message: "no" } }
            : { ok: true, result: { events: [] } };
        }) as never,
      },
    };
  };

  test("the thread, titled by the text's start, then the text as its first message", async () => {
    const { rpc, sent } = fake();
    const id = await startThread(
      rpc,
      "aaaaaaaaaaaa",
      "  Revisar o fluxo de Pix\ncom o time de pagamentos ",
      "Thread",
    );
    expect(id).toMatch(/^[0-9a-f]{8}$/);
    expect(sent.map((one) => one.room)).toEqual([
      "aaaaaaaaaaaa",
      "aaaaaaaaaaaa",
    ]);
    expect(sent[0]!.command).toEqual({
      t: "epic",
      title: "Revisar o fluxo de Pix",
      id,
      via: "inbox",
    });
    const msg = sent[1]!.command as Extract<RoomCommand, { t: "msg" }>;
    expect(msg.t).toBe("msg");
    expect(msg.thread).toBe(id);
    expect(msg.text).toBe("Revisar o fluxo de Pix\ncom o time de pagamentos");
    expect(msg.client_id).toBeTruthy();
  });

  test("a refused thread sends no message and rejects", async () => {
    const { rpc, sent } = fake("epic");
    await expect(
      startThread(rpc, "aaaaaaaaaaaa", "Oi", "Thread"),
    ).rejects.toThrow("no");
    expect(sent).toHaveLength(1);
  });

  test("an empty text sends nothing", async () => {
    const { rpc, sent } = fake();
    await expect(
      startThread(rpc, "aaaaaaaaaaaa", "   ", "Thread"),
    ).rejects.toThrow();
    expect(sent).toHaveLength(0);
  });
});

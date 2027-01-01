import { describe, expect, test } from "bun:test";
import type { MeFriendRequest, MeInvite, OrgRoom } from "../shared/schemas";
import { phonePlace } from "../web/features/app-navigation/dms/list";
import {
  firstOnes,
  requestEntries,
  type Waiting,
} from "../web/features/app-navigation/requests/entries";

const invite = (id: string) =>
  ({
    book_id: id,
    title: `Sala ${id}`,
    inviter: "bia@x.co",
    inviter_name: "Bia",
    inviter_avatar: null,
    icon: null,
  }) as unknown as MeInvite;
const message = (email: string, msg: string | null) =>
  ({ email, name: null, avatar: null, msg }) as unknown as MeFriendRequest;
const company = {
  id: "org",
  title: "Geral",
  icon: null,
  people: 1,
  opened_by: "caio@x.co",
  opened_by_name: "Caio",
} as unknown as OrgRoom;
const waiting: Waiting = {
  invites: [invite("a"), invite("b")],
  requests: [message("novo@y.co", "oi"), message("outro@y.co", null)],
  company: [company],
};

describe("Pedidos", () => {
  test("invites, then messages, then company rooms, each with its words", () => {
    const rows = requestEntries(waiting, {}, "pt");
    expect(rows.map((row) => row.key)).toEqual([
      "room:a",
      "room:b",
      "dm:novo@y.co",
      "dm:outro@y.co",
      "org:org",
    ]);
    expect(rows[2]).toMatchObject({ meta: "“oi”", full: "oi" });
    expect(rows[3]?.full).toBeUndefined();
    expect(rows.map((row) => row.declines)).toEqual([
      true,
      true,
      true,
      true,
      false,
    ]);
    // No handler yet: the buttons are disabled.
    expect(rows.every((row) => row.answer === undefined)).toBe(true);
  });

  test("each answer goes to its own request; a company room only takes a yes", async () => {
    const calls: unknown[] = [];
    const rows = requestEntries(
      waiting,
      {
        onjoin: async (...call) => void calls.push(call),
        onanswer: async (...call) => void calls.push(call),
        oncompany: async (...call) => void calls.push(call),
      },
      "pt",
    );
    await rows[1]?.answer?.(false);
    await rows[2]?.answer?.(true);
    await rows[4]?.answer?.(false);
    await rows[4]?.answer?.(true);
    expect(calls).toEqual([["b", false], ["novo@y.co", true], ["org"]]);
  });

  test("the limit counts invites and messages, not company rooms", () => {
    const first = firstOnes(waiting, 3);
    expect([
      first.invites.length,
      first.requests.length,
      first.company.length,
    ]).toEqual([2, 1, 1]);
    expect(firstOnes(waiting, 4)).toBe(waiting);
  });
});

test("the phone's Home and Inbox rows: one is the open place, none in a room", () => {
  expect(phonePlace({ roomId: null, inbox: false })).toBe("home");
  expect(phonePlace({ roomId: null, inbox: true })).toBe("inbox");
  expect(phonePlace({ roomId: "a", inbox: true })).toBeNull();
});

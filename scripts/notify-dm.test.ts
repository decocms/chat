// DMs from other deco systems (src/notifyDm.ts): only to the people in NOTIFY_DM_TO, from NOTIFY_FROM, once per key.
import { expect, test } from "bun:test";
import { mayNotify, notifyDm, type NotifyDeps } from "../src/notifyDm";
import type { PostMessageResult } from "../shared/schemas";

const FROM = "financeiro@deco.cx";
const env = (to?: string, from: string | undefined = FROM) =>
  ({ NOTIFY_FROM: from, NOTIFY_DM_TO: to }) as Parameters<typeof notifyDm>[0];

/** A DM room per pair, and a room that keeps one message per key (a retry with the same key is the same message). */
function fakes(canDm = true) {
  const sent: { room: string; from: string; text: string; key: string }[] = [];
  const deps: NotifyDeps = {
    openDm: async (_env, from, to) => (canDm ? `dm:${from}:${to}` : null),
    post: async (_env, room, from, text, key): Promise<PostMessageResult> => {
      if (text.includes("sk-ant-")) return { ok: false, error: "blocked: looks like a secret" };
      const i = sent.findIndex((m) => m.room === room && m.key === key);
      if (i >= 0) return { ok: true, id: i + 1, thread: "main" };
      sent.push({ room, from, text, key });
      return { ok: true, id: sent.length, thread: "main" };
    },
  };
  return { sent, deps };
}

const body = { to: "Pelinsari@deco.cx", text: "Gasto novo no cartão", key: "card_purchase_123" };

test("the list is emails with commas, case ignored, or *; empty is nobody", () => {
  expect(mayNotify("pelinsari@deco.cx", "Pelinsari@Deco.cx")).toBe(true);
  expect(mayNotify(" a@deco.cx , pelinsari@deco.cx ", "pelinsari@deco.cx")).toBe(true);
  expect(mayNotify("pelinsari@deco.cx", "bia@deco.cx")).toBe(false);
  expect(mayNotify("*", "bia@deco.cx")).toBe(true);
  expect(mayNotify(undefined, "pelinsari@deco.cx")).toBe(false);
  expect(mayNotify("", "pelinsari@deco.cx")).toBe(false);
});

test("a person in the list gets one DM from NOTIFY_FROM", async () => {
  const { sent, deps } = fakes();
  const out = await notifyDm(env("pelinsari@deco.cx"), body, deps);
  expect(out).toEqual({ ok: true, room: `dm:${FROM}:pelinsari@deco.cx`, id: 1, from: FROM, to: "pelinsari@deco.cx" });
  expect(sent).toEqual([{ room: `dm:${FROM}:pelinsari@deco.cx`, from: FROM, text: body.text, key: body.key }]);
});

test("the same key again is the same message", async () => {
  const { sent, deps } = fakes();
  await notifyDm(env("pelinsari@deco.cx"), body, deps);
  const again = await notifyDm(env("pelinsari@deco.cx"), body, deps);
  expect(again.ok && again.id).toBe(1);
  expect(sent.length).toBe(1);
});

test("a person not in the list gets nothing", async () => {
  const { sent, deps } = fakes();
  const out = await notifyDm(env("pelinsari@deco.cx"), { ...body, to: "bia@deco.cx" }, deps);
  expect(out).toEqual({ ok: false, status: 403, error: "recipient not allowed" });
  expect(sent.length).toBe(0);
});

test("without NOTIFY_FROM nothing is sent", async () => {
  const { sent, deps } = fakes();
  expect(await notifyDm(env("*", ""), body, deps)).toEqual({ ok: false, status: 503, error: "not configured" });
  expect(sent.length).toBe(0);
});

test("the sender does not DM itself", async () => {
  const { deps } = fakes();
  const out = await notifyDm(env("*"), { ...body, to: FROM }, deps);
  expect(out.ok).toBe(false);
});

test("a person the sender cannot DM (no account, not a colleague) is 404", async () => {
  const { deps } = fakes(false);
  expect(await notifyDm(env("*"), body, deps)).toEqual({ ok: false, status: 404, error: "cannot dm" });
});

test("a text that the room refuses comes back as 422", async () => {
  const { sent, deps } = fakes();
  const out = await notifyDm(env("*"), { ...body, text: "sk-ant-abc" }, deps);
  expect(out).toEqual({ ok: false, status: 422, error: "blocked: looks like a secret" });
  expect(sent.length).toBe(0);
});

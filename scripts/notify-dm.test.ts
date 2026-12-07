// DMs from other deco systems (src/notifyDm.ts): from SYSTEM_DM_SENDER, once per key; while SYSTEM_DM_TEST_ONLY_TO is
// set, only to the people in it.
import { expect, test } from "bun:test";
import { mayNotify, notifyDm, type NotifyDeps } from "../src/notifyDm";
import type { PostMessageResult } from "../shared/schemas";

const FROM = "financeiro@deco.cx";
const env = (to?: string, from: string | undefined = FROM) =>
  ({ SYSTEM_DM_SENDER: from, SYSTEM_DM_TEST_ONLY_TO: to }) as Parameters<typeof notifyDm>[0];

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

test("the test list is emails with commas, case ignored; no list is everyone", () => {
  expect(mayNotify("pelinsari@deco.cx", "Pelinsari@Deco.cx")).toBe(true);
  expect(mayNotify(" a@deco.cx , pelinsari@deco.cx ", "pelinsari@deco.cx")).toBe(true);
  expect(mayNotify("pelinsari@deco.cx", "bia@deco.cx")).toBe(false);
  expect(mayNotify(undefined, "bia@deco.cx")).toBe(true);
  expect(mayNotify("", "bia@deco.cx")).toBe(true);
  expect(mayNotify(" , ", "bia@deco.cx")).toBe(true);
});

test("a person in the test list gets one DM from SYSTEM_DM_SENDER", async () => {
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

test("while the test list is set, a person not in it gets nothing", async () => {
  const { sent, deps } = fakes();
  const out = await notifyDm(env("pelinsari@deco.cx"), { ...body, to: "bia@deco.cx" }, deps);
  expect(out).toEqual({ ok: false, status: 403, error: "recipient not allowed" });
  expect(sent.length).toBe(0);
});

test("without SYSTEM_DM_SENDER nothing is sent", async () => {
  const { sent, deps } = fakes();
  expect(await notifyDm(env(undefined, ""), body, deps)).toEqual({ ok: false, status: 503, error: "not configured" });
  expect(sent.length).toBe(0);
});

test("the sender does not DM itself", async () => {
  const { deps } = fakes();
  const out = await notifyDm(env(), { ...body, to: FROM }, deps);
  expect(out.ok).toBe(false);
});

test("a person the sender cannot DM (no account, not a colleague) is 404", async () => {
  const { deps } = fakes(false);
  expect(await notifyDm(env(), body, deps)).toEqual({ ok: false, status: 404, error: "cannot dm" });
});

test("a text that the room refuses comes back as 422", async () => {
  const { sent, deps } = fakes();
  const out = await notifyDm(env(), { ...body, text: "sk-ant-abc" }, deps);
  expect(out).toEqual({ ok: false, status: 422, error: "blocked: looks like a secret" });
  expect(sent.length).toBe(0);
});

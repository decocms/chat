import { expect, test } from "bun:test";
import {
  continuesLine,
  deferOff,
  dueOffs,
  foldPresence,
  OFF_GRACE,
  PRESENCE_WINDOW,
  presenceText,
  type PresenceEvent,
  type PresenceGroup,
} from "../shared/presenceLine";
import { unreadLine } from "../shared/threadForYou";

const NAMES: Record<string, string> = {
  "ana@x.test": "Ana",
  "bia@x.test": "Bia",
  "caio@x.test": "Caio",
};
const name = (email: string) => NAMES[email] ?? email;
const fold = (events: PresenceEvent[]) =>
  events.reduce<PresenceGroup | null>(
    (g, e, i) => foldPresence(g, e, i),
    null,
  )!;
const on = (email: string, agent = "claude"): PresenceEvent => ({
  t: "listen",
  email,
  agent,
  on: true,
});
const off = (email: string, agent = "claude"): PresenceEvent => ({
  t: "listen",
  email,
  agent,
  on: false,
});

test("one join, and several joins in one line", () => {
  expect(
    presenceText(fold([{ t: "join", email: "ana@x.test" }]), name, false),
  ).toBe("Ana entrou na sala.");
  const three = fold(
    ["ana@x.test", "bia@x.test", "caio@x.test", "ana@x.test"].map((email) => ({
      t: "join",
      email,
    })),
  );
  expect(presenceText(three, name, false)).toBe(
    "Ana, Bia e Caio entraram na sala.",
  );
  expect(presenceText(three, name, true)).toBe(
    "Ana, Bia and Caio joined the room.",
  );
});

test("an agent's start and stop, with a full-width ＠ that mentions nobody", () => {
  expect(presenceText(fold([on("ana@x.test")]), name, false)).toBe(
    "＠claude de Ana começou a ouvir.",
  );
  expect(presenceText(fold([off("ana@x.test")]), name, true)).toBe(
    "Ana's ＠claude stopped listening.",
  );
  expect(presenceText(fold([on("ana@x.test")]), name, false)).not.toContain(
    "@",
  );
});

test("a flap folds to its net change: on, off, on says it started once; off, on says nothing", () => {
  expect(
    presenceText(
      fold([on("ana@x.test"), off("ana@x.test"), on("ana@x.test")]),
      name,
      false,
    ),
  ).toBe("＠claude de Ana começou a ouvir.");
  expect(
    presenceText(fold([off("ana@x.test"), on("ana@x.test")]), name, false),
  ).toBe("");
  // Another agent of the same person is its own entry.
  expect(
    presenceText(
      fold([
        { t: "join", email: "bia@x.test" },
        on("ana@x.test"),
        on("ana@x.test", "codex"),
      ]),
      name,
      false,
    ),
  ).toBe(
    "Bia entrou na sala. ＠claude de Ana começou a ouvir. ＠codex de Ana começou a ouvir.",
  );
});

test("a line goes on only while it is the last message in main and recent", () => {
  const line = { id: 7, last: 1_000 };
  expect(continuesLine(line, 7, 1_000 + PRESENCE_WINDOW)).toBe(true);
  expect(continuesLine(line, 8, 1_001)).toBe(false);
  expect(continuesLine(line, 7, 1_001 + PRESENCE_WINDOW)).toBe(false);
  expect(continuesLine(null, 7, 1_001)).toBe(false);
});

test("a stop waits its grace: a start in time cancels it, else the alarm posts it", () => {
  const stop = deferOff({}, off("ana@x.test"), 100);
  expect(stop.post).toBeNull();
  // The listener woke to read the room and listens again: nothing to show.
  expect(deferOff(stop.pending, on("ana@x.test"), 200)).toEqual({
    pending: {},
    post: null,
  });
  // A start with no stop waiting shows; a join is never held.
  expect(deferOff({}, on("ana@x.test"), 200).post).toEqual(on("ana@x.test"));
  expect(
    deferOff(stop.pending, { t: "join", email: "bia@x.test" }, 200).post,
  ).toEqual({ t: "join", email: "bia@x.test" });
  expect(dueOffs(stop.pending, 100 + OFF_GRACE - 1)).toEqual({
    due: [],
    pending: stop.pending,
    next: 100 + OFF_GRACE,
  });
  expect(dueOffs(stop.pending, 100 + OFF_GRACE)).toEqual({
    due: [off("ana@x.test")],
    pending: {},
    next: null,
  });
});

test("a presence line is no unread message", () => {
  const line = {
    id: 1,
    author: "ai",
    kind: null,
    tag: "presence",
    text: "Ana entrou na sala.",
  };
  expect(unreadLine(line, "bia@x.test")).toBe(false);
  expect(unreadLine({ ...line, tag: null }, "bia@x.test")).toBe(true);
});

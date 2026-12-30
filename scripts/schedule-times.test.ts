// "Programar envio" in the browser: the times it offers in the person's own zone (web/features/schedule/times.ts), the
// row over the composer, what the store keeps, and what a refused change shows.
//   bun test scripts/schedule-times.test.ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { get } from "svelte/store";
import type { CommandOutcome, RoomCommand } from "../shared/commands";
import type { ScheduledItem } from "../shared/schedule";
import {
  chosenTime,
  dayAt,
  daysTo,
  monthDays,
  monthOf,
  pickerStart,
  quickTimes,
  whenText,
  zoneName,
} from "../web/features/schedule/times";
import {
  createScheduledStore,
  scheduledHere,
} from "../web/features/schedule/store";
import { scheduledNeed } from "../web/features/schedule/rows";
import { createScheduleDesk } from "../web/features/schedule/desk";
import { rank } from "../web/features/composer/slotMachine";

const before = process.env.TZ;
beforeAll(() => void (process.env.TZ = "America/Sao_Paulo"));
afterAll(() => {
  if (before === undefined) delete process.env.TZ;
  else process.env.TZ = before;
});
const t = (text: string, vars: Record<string, string | number> = {}) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key]));
// São Paulo is UTC-3 all year.
const at = (local: string) => Date.parse(`${local}:00-03:00`);
const offered = (now: number) =>
  quickTimes(now).map(
    ({ key, at }) => `${key} ${new Date(at).toISOString().slice(0, 16)}`,
  );

describe("the times of the menu", () => {
  test("today: the next of 09:00, 13:00 and 18:00 that is 30 minutes away", () => {
    const today = (now: string) =>
      quickTimes(at(now)).find((time) => time.key === "today")?.at;
    expect(today("2026-12-29T00:00")).toBe(at("2026-12-29T09:00"));
    expect(today("2026-12-29T08:30")).toBe(at("2026-12-29T09:00"));
    expect(today("2026-12-29T08:31")).toBe(at("2026-12-29T13:00"));
    expect(today("2026-12-29T17:30")).toBe(at("2026-12-29T18:00"));
    expect(today("2026-12-29T17:31")).toBeUndefined();
  });
  test("around midnight the days turn with the person's day, not UTC's", () => {
    // Tuesday 23:59 in São Paulo is Wednesday in UTC.
    expect(offered(at("2026-12-29T23:59"))).toEqual([
      "tomorrow 2026-12-30T12:00",
      "monday 2027-01-04T12:00",
    ]);
    expect(offered(at("2026-12-30T00:00"))).toEqual([
      "today 2026-12-30T12:00",
      "tomorrow 2026-12-31T12:00",
      "monday 2027-01-04T12:00",
    ]);
  });
  test("a Friday night: tomorrow is Saturday, and Monday is the next one, in the new year", () => {
    expect(offered(at("2027-01-01T22:00"))).toEqual([
      "tomorrow 2027-01-02T12:00",
      "monday 2027-01-04T12:00",
    ]);
  });
  test("Sunday has no Monday row (it is tomorrow), and Monday offers the next one", () => {
    expect(offered(at("2027-01-03T20:00"))).toEqual([
      "tomorrow 2027-01-04T12:00",
    ]);
    expect(offered(at("2027-01-04T20:00"))).toEqual([
      "tomorrow 2027-01-05T12:00",
      "monday 2027-01-11T12:00",
    ]);
  });
  test("every time is in the future at every minute of a week", () => {
    const start = at("2026-12-28T00:00");
    for (let minute = 0; minute < 7 * 24 * 60; minute += 7) {
      const now = start + minute * 60_000;
      for (const time of quickTimes(now))
        expect(time.at - now).toBeGreaterThanOrEqual(30 * 60_000);
    }
  });
});

describe("another zone", () => {
  test("the same moment has the person's own day and hour, and a day of a clock change is one day", () => {
    process.env.TZ = "Europe/Lisbon";
    try {
      const now = Date.parse("2026-03-28T22:00:00Z"); // the clocks go forward on the 29th
      expect(new Date(pickerStart(now)).toISOString()).toBe(
        "2026-03-29T08:00:00.000Z",
      );
      expect(daysTo(dayAt(now, 2), now)).toBe(2);
      expect(whenText(pickerStart(now), now, "pt-BR", t)).toBe("amanhã, 09:00");
      expect(zoneName("pt-BR", now)).toMatch(/Europa|Lisboa|Portugal/);
    } finally {
      process.env.TZ = "America/Sao_Paulo";
    }
  });
});

describe("the words", () => {
  test("today, tomorrow, a day, a day of a far year", () => {
    const now = at("2026-12-28T10:00"),
      say = (local: string, locale = "pt-BR") =>
        whenText(at(local), now, locale, t);
    expect(say("2026-12-28T13:00")).toBe("hoje, 13:00");
    expect(say("2026-12-29T09:00")).toBe("amanhã, 09:00");
    expect(say("2027-01-04T09:00")).toBe("seg, 4/1, 09:00");
    expect(say("2027-01-04T09:00", "en-US")).toBe("Mon, 1/4, 09:00");
    expect(say("2027-12-06T09:00")).toBe("seg, 6/12/2027, 09:00");
    expect(zoneName("pt-BR", now)).toBe("Horário de Brasília");
  });
});

describe("the picker", () => {
  test("a day and an hour, and nothing for an empty hour", () => {
    const day = dayAt(at("2026-12-31T15:00"));
    expect(chosenTime(day, "00:05")).toBe(at("2026-12-31T00:05"));
    expect(chosenTime(day, "")).toBeNaN();
  });
  test("the month: the past days, today, and the first day's column", () => {
    const now = at("2026-12-28T23:30"),
      days = monthDays(monthOf(now), now);
    expect(days).toHaveLength(31);
    expect(days[0]).toMatchObject({ day: 1, week: 2, past: true });
    expect(days.find((day) => day.today)?.day).toBe(28);
    expect(days.filter((day) => !day.past)).toHaveLength(4);
    expect(monthDays(monthOf(now, 1), now)[0]).toMatchObject({ week: 5 });
  });
});

const item = (
  id: string,
  over: Partial<ScheduledItem> = {},
): ScheduledItem => ({
  id,
  thread: "main",
  text: id,
  at: 100,
  state: "waiting",
  ...over,
});
describe("the row over the composer", () => {
  const now = at("2026-12-28T10:00"),
    run = { undo() {}, open() {} };
  const row = (items: ScheduledItem[], undo: ScheduledItem | null = null) => {
    const need = scheduledNeed(items, undo, now, "pt-BR", t, run);
    return need && [need.icon, need.title, need.detail, need.actions[0]?.label];
  };
  test("how many and the next time; the failed first; a cancelled one for a moment", () => {
    const one = item("a", { at: at("2026-12-28T13:00") });
    expect(row([])).toBeNull();
    expect(row([one])).toEqual([
      "clock",
      "1 programada",
      "Envia hoje, 13:00",
      "Ver",
    ]);
    expect(row([one, item("b", { at: at("2026-12-30T09:00") })])).toEqual([
      "clock",
      "2 programadas",
      "Próxima: hoje, 13:00",
      "Ver",
    ]);
    const bad = item("não foi", { state: "failed" });
    expect(row([bad, one])).toEqual([
      "alert-circle",
      "1 não enviada",
      "não foi",
      "Ver",
    ]);
    expect(row([bad, one], one)).toEqual([
      "trash-01",
      "Cancelada",
      "a",
      "Desfazer",
    ]);
  });
  test("it is the last of the slot", () => {
    expect(
      rank({
        results: [],
        link: "reconnecting",
        needs: [
          { id: "scheduled", kind: "scheduled" },
          { id: "review", kind: "review" },
        ],
      }),
    ).toEqual(["review", "link:reconnecting", "scheduled"]);
  });
  test("each thread has its own; main has the failed ones of a thread that is gone", () => {
    const items = [
      item("late", { at: 300 }),
      item("soon", { at: 200 }),
      item("there", { thread: "t1" }),
      item("lost", { thread: "gone", state: "failed" }),
      item("waits", { thread: "gone" }),
    ];
    const ids = (thread: string) =>
      scheduledHere(items, thread, (one) => one !== "gone").map((i) => i.id);
    expect(ids("main")).toEqual(["lost", "soon", "late"]);
    expect(ids("t1")).toEqual(["there"]);
  });
});

test("the store takes the newest list only, and asks again when there is a newer one", () => {
  const store = createScheduledStore(),
    room = () => get(store.state).get("k");
  store.expire("k");
  expect(room()).toMatchObject({ stale: true, ask: 1 });
  store.expire("k"); // the first request can have failed
  expect(room()?.ask).toBe(2);
  store.receive("k", { t: "scheduled", rev: 3, items: [item("a")] });
  store.receive("k", { t: "scheduled", rev: 3 });
  store.receive("k", { t: "scheduled", rev: 2, items: [] });
  expect(room()).toMatchObject({ stale: false, items: [{ id: "a" }] });
  store.receive("k", { t: "scheduled", rev: 4 });
  expect(room()).toMatchObject({ stale: true, ask: 3, items: [{ id: "a" }] });
});

describe("what the person does", () => {
  function desk(answer: (command: RoomCommand) => CommandOutcome) {
    const sent: string[] = [],
      said: string[] = [],
      timers: (() => void)[] = [];
    return {
      sent,
      said,
      timers,
      desk: createScheduleDesk({
        request: async (command) => (sent.push(command.t), answer(command)),
        say: (text) => void said.push(text),
        schedule: (run) => timers.push(run),
        cancel: () => {},
      }),
    };
  }
  test("a cancel shows when the room took it, and Desfazer goes after its time", async () => {
    const w = desk(() => ({ ok: true })),
      state = () => get(w.desk.state);
    const cancel = w.desk.cancel(item("a"));
    expect(state().undo).toBeNull();
    // A second press while it goes does nothing.
    expect(await w.desk.cancel(item("a"))).toBe(false);
    expect(await cancel).toBe(true);
    expect(state().undo?.id).toBe("a");
    w.timers[0]!();
    expect(state().undo).toBeNull();
    expect(await w.desk.undo()).toBe(false);
    expect(w.sent).toEqual(["schedule.cancel"]);
  });
  test("too late to cancel: it says so, offers no Desfazer and reads the list again", async () => {
    const w = desk((command) =>
      command.t === "schedule.cancel"
        ? { ok: false, error: "this scheduled message was already sent" }
        : { ok: true },
    );
    expect(await w.desk.cancel(item("a"))).toBe(false);
    expect(get(w.desk.state)).toMatchObject({
      undo: null,
      problem: { action: "Não deu para cancelar." },
    });
    expect(w.said).toEqual([]);
    expect(w.sent).toEqual(["schedule.cancel", "schedule.list"]);
  });
  test("the picker of an item goes back to the list; Enviar agora closes it", async () => {
    const w = desk(() => ({ ok: true }));
    w.desk.open({ kind: "when", item: item("a") });
    w.desk.close();
    expect(get(w.desk.state).sheet).toEqual({ kind: "list" });
    await w.desk.sendNow(item("a"));
    expect(get(w.desk.state).sheet).toBeNull();
    expect(w.said).toEqual(["Enviada"]);
  });
});

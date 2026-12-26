// The inbox-zero reward (web/features/reward) and its photo of the day (src/dayPhoto.ts).
import { expect, test } from "bun:test";
import {
  closedSince,
  emptyLog,
  loadLog,
  openThreads,
  rewardShows,
  rewardSummary,
  saveLog,
  streak,
  threadWho,
  withClosed,
  withZero,
} from "../web/features/reward/model";
import type { Conversation, Facts } from "../shared/state/types";
import type { InboxThread } from "../shared/schemas";
import {
  type Kv,
  LANDSCAPES,
  commonsPhotos,
  photoFor,
  pickByDay,
  zoneCity,
} from "../src/dayPhoto";

const day = "2026-12-09";
const me = "me@example.test";

const head = (
  room: string,
  thread: string,
  over: Partial<InboxThread> = {},
): InboxThread => ({
  book_id: room,
  room,
  thread,
  title: thread,
  why: ["wrote"],
  creator: "ana@example.test",
  creator_agent: null,
  last: null,
  ts: 1,
  done: false,
  status: "doing",
  tasks: { done: 0, total: 0 },
  ...over,
});
const conversation = (
  one: InboxThread,
  over: Partial<Conversation> = {},
): Conversation => ({
  room: one.book_id,
  thread: one.thread,
  red: 0,
  mention: false,
  bold: false,
  readId: 0,
  lastId: 0,
  at: one.ts,
  asks: [],
  done: false,
  dismissed: false,
  head: one,
  ...over,
});
const factsOf = (list: Conversation[]): Facts => ({
  rooms: new Map(),
  folders: [],
  conversations: new Map(list.map((one) => [`${one.room}/${one.thread}`, one])),
});

test("the reward replaces only a list that you emptied today, never one that was already empty", () => {
  expect(rewardShows(0, 0)).toBe(false);
  expect(rewardShows(1, 2)).toBe(false);
  expect(rewardShows(0, 1)).toBe(true);
});

test("a thread you closed is one that was open in your Inbox and is done or dismissed now", () => {
  const a = head("r", "a"),
    b = head("r", "b"),
    c = head("s", "c");
  const before = openThreads(
    factsOf([conversation(a), conversation(b), conversation(c)]),
    me,
  );
  expect([...before.keys()].sort()).toEqual(["r/a", "r/b", "s/c"]);
  const now = factsOf([
    conversation(a, { done: true }),
    conversation(b),
    conversation(c, { dismissed: true }),
  ]);
  expect(closedSince(before, now).map((one) => one.key)).toEqual([
    "r/a",
    "s/c",
  ]);
  // Gone from the state (another account, a room you left): not closed by you.
  expect(closedSince(before, factsOf([]))).toEqual([]);
  // A done thread is not open, so it is not closed twice.
  expect(openThreads(now, me).has("r/a")).toBe(false);
});

test("who you unblocked: who opened the thread and who wrote last, never you", () => {
  expect(
    threadWho(
      head("r", "a", {
        creator: me,
        last: {
          id: 2,
          author: "bruno@example.test",
          author_name: "Bruno Lima",
          kind: null,
          name: null,
          via: null,
          text: "ok",
        },
      }),
      me,
    ),
  ).toEqual([
    { kind: "person", email: "bruno@example.test", name: "Bruno Lima" },
  ]);
  expect(
    threadWho(
      head("r", "b", {
        creator: me,
        creator_agent: { via: "claude" },
        last: {
          id: 3,
          author: "ai",
          author_name: null,
          kind: null,
          name: null,
          via: null,
          text: "feito",
        },
      }),
      me,
    ),
  ).toEqual([
    { kind: "agent", name: "agent", via: "claude" },
    { kind: "agent", name: "vibe", via: null },
  ]);
});

test("what you closed per room and in all, a new day, and the streak", () => {
  const ana = {
    kind: "person" as const,
    email: "ana@example.test",
    name: "Ana",
  };
  let log = withClosed(emptyLog(day), day, [
    { key: "r/a", room: "r", who: [ana] },
    { key: "s/c", room: "s", who: [ana] },
  ]);
  log = withClosed(log, day, [{ key: "r/a", room: "r", who: [] }]);
  expect(rewardSummary(log, day, "r")).toEqual({ threads: 1, who: [ana] });
  expect(rewardSummary(log, day)).toEqual({ threads: 2, who: [ana] });
  expect(rewardSummary(log, "2026-12-10").threads).toBe(0);
  let zero = withZero(
    withZero(withZero(log, "2026-11-30"), "2026-12-08"),
    day,
  ).zero;
  expect(streak(zero, day)).toBe(2);
  expect(streak(zero, "2026-12-10")).toBe(0);
  zero = withZero(
    withZero(emptyLog("2027-01-01"), "2026-12-31"),
    "2027-01-01",
  ).zero;
  expect(streak(zero, "2027-01-01")).toBe(2);
});

test("the log is per person, and broken storage is an empty log", () => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  };
  saveLog("ana@example.test", withZero(emptyLog(day), day), storage);
  expect(loadLog("ana@example.test", day, storage).zero).toEqual([day]);
  expect(loadLog("bruno@example.test", day, storage).zero).toEqual([]);
  store.set("vb:reward:ana@example.test", "{");
  expect(loadLog("ana@example.test", day, storage)).toEqual(emptyLog(day));
  const throwing = {
    getItem: () => {
      throw new Error("denied");
    },
  };
  expect(loadLog("ana@example.test", day, throwing)).toEqual(emptyLog(day));
});

test("the photo is the same all day and changes with the day", () => {
  expect(LANDSCAPES.length).toBeGreaterThanOrEqual(30);
  for (const photo of LANDSCAPES)
    expect(new URL(photo.url).host).toMatch(/^(upload|thumb)\.wikimedia\.org$/);
  expect(pickByDay(LANDSCAPES, day)).toBe(pickByDay(LANDSCAPES, day));
  const week = new Set(
    ["01", "02", "03", "04", "05", "06", "07"].map((d) =>
      pickByDay(LANDSCAPES, `2026-12-${d}`),
    ),
  );
  expect(week.size).toBeGreaterThan(1);
  // The city is the time zone's, and only a real zone with a city passes (the cache's keys stay few).
  expect(zoneCity("America/Sao_Paulo")).toBe("Sao Paulo");
  expect(zoneCity("America/Argentina/Buenos_Aires")).toBe("Buenos Aires");
  expect(zoneCity("Europe/Nowhere")).toBeNull();
  expect(zoneCity("UTC")).toBeNull();
  expect(zoneCity("Etc/GMT+3")).toBeNull();
  expect(zoneCity('America/x" OR 1')).toBeNull();
  expect(zoneCity(undefined)).toBeNull();
});

const commons = (pages: unknown[]) => ({ query: { pages } });
const file = (
  title: string,
  over: Record<string, unknown> = {},
  license = "CC BY-SA 4.0",
  artist = "<a href='x'>Ana</a>",
) => ({
  title,
  imageinfo: [
    {
      thumburl: `https://upload.wikimedia.org/thumb/${encodeURIComponent(title)}.jpg?utm_source=x`,
      descriptionurl: `https://commons.wikimedia.org/wiki/${encodeURIComponent(title)}`,
      width: 3000,
      height: 2000,
      extmetadata: {
        LicenseShortName: { value: license },
        Artist: { value: artist },
      },
      ...over,
    },
  ],
});

test("Commons: only free, credited, landscape photos of the city, from Commons' hosts", () => {
  const out = commonsPhotos(
    commons([
      file("File:Curitiba skyline.jpg"),
      file("File:Curitiba tall.jpg", { width: 1000, height: 2000 }),
      file("File:Curitiba copyrighted.jpg", {}, "All rights reserved"),
      file("File:Curitiba nobody.jpg", {}, "CC0", ""),
      file("File:Other city.jpg"),
      file("File:Curitiba elsewhere.jpg", {
        thumburl: "https://evil.example/x.jpg",
      }),
    ]),
    "Curitiba",
  );
  expect(out).toEqual([
    {
      url: "https://upload.wikimedia.org/thumb/File%3ACuritiba%20skyline.jpg.jpg",
      page: "https://commons.wikimedia.org/wiki/File%3ACuritiba%20skyline.jpg",
      author: "Ana",
      license: "CC BY-SA 4.0",
    },
  ]);
});

test("photoFor: one Commons call per city per day, failures kept briefly, a landscape when nothing fits", async () => {
  const kv = new Map<string, { value: string; ttl?: number }>();
  const store: Kv = {
    get: async (key: string) => kv.get(key)?.value ?? null,
    put: async (
      key: string,
      value: string,
      options?: { expirationTtl?: number },
    ) => {
      kv.set(key, { value, ttl: options?.expirationTtl });
    },
  };
  let calls = 0;
  const ok = (async () => {
    calls++;
    return Response.json(commons([file("File:Recife panorama.jpg")]));
  }) as unknown as typeof fetch;
  const a = await photoFor("Recife", day, store, ok);
  const b = await photoFor("Recife", day, store, ok);
  expect(a).toEqual(b);
  expect(a.city).toBe("Recife");
  expect(calls).toBe(1);
  expect(await photoFor(null, day, store, ok)).toEqual({
    ...pickByDay(LANDSCAPES, day)!,
    city: null,
  });
  expect(calls).toBe(1);
  const down = (async () => {
    calls++;
    return new Response("no", { status: 503 });
  }) as unknown as typeof fetch;
  expect((await photoFor("Recife", "2026-12-10", store, down)).city).toBeNull();
  expect((await photoFor("Recife", "2026-12-10", store, down)).city).toBeNull();
  expect(calls).toBe(2);
  // Commons' "too busy" comes with a 200: kept briefly too, never as "nothing usable" for the day.
  const busy = (async () => {
    calls++;
    return Response.json({ error: { code: "cirrussearch-too-busy-error" } });
  }) as unknown as typeof fetch;
  expect((await photoFor("Natal", day, store, busy)).city).toBeNull();
  expect([...kv.values()].map((entry) => entry.ttl)).toEqual([
    172800, 600, 600,
  ]);
});

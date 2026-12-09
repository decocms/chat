// The inbox-zero reward (web/features/reward) and its photo of the day (src/dayPhoto.ts).
import { expect, test } from "bun:test";
import {
  doneSince,
  emptyLog,
  inboxItems,
  inboxRewardShows,
  leftInbox,
  loadLog,
  rewardSummary,
  roomRewardShows,
  saveLog,
  streak,
  threadWho,
  withClosed,
  withZero,
} from "../web/features/reward/model";
import { inboxChips } from "../web/features/room-sidebar/inbox";
import {
  type Kv,
  LANDSCAPES,
  cityName,
  commonsPhotos,
  photoFor,
  pickByDay,
} from "../src/dayPhoto";

const day = "2026-12-09";

test("a room rewards only a 'Pra você' that you emptied today, never one that was already empty", () => {
  expect(roomRewardShows(0, 0)).toBe(false);
  expect(roomRewardShows(1, 2)).toBe(false);
  expect(roomRewardShows(0, 1)).toBe(true);
  expect(inboxRewardShows(true, 0)).toBe(false);
  expect(inboxRewardShows(true, 3)).toBe(true);
  // The chip stays while it shows the reward, and goes as before without it.
  expect(inboxChips({ you: 0, all: 3, done: 1 }, "you").chips).toEqual([
    "all",
    "done",
  ]);
  expect(inboxChips({ you: 0, all: 3, done: 1 }, "you", true)).toEqual({
    chips: ["you", "all", "done"],
    selected: "you",
  });
});

test("a thread you closed is one that was open for you and is done now", () => {
  const rows = [
    { epic: { id: "a" }, done: true },
    { epic: { id: "b" }, done: true },
    { epic: { id: "c" }, done: false },
  ];
  expect(doneSince(new Set(["a", "c"]), rows)).toEqual(["a"]);
  expect(leftInbox([{ key: "x" }, { key: "y" }], [{ key: "y" }])).toEqual([
    { key: "x" },
  ]);
});

test("who you unblocked, what you closed, and the streak", () => {
  const who = threadWho(
    [
      { author: "me@example.test" },
      { author: "ana@example.test" },
      { author: "ana@example.test" },
      {
        author: "me@example.test",
        kind: "agent",
        agent_name: "Claude",
        agent_kind: "claude",
      },
      { author: "ai" },
      { author: "bruno@example.test", deleted: true },
    ],
    "me@example.test",
    (email) => email.split("@")[0]!,
  );
  expect(who).toEqual([
    { kind: "person", email: "ana@example.test", name: "ana" },
    { kind: "agent", name: "Claude", via: "claude" },
    { kind: "agent", name: "vibe", via: null },
  ]);
  let log = withClosed(emptyLog(day), day, [
    { key: "r/t1", room: "r", kind: "thread", who },
  ]);
  log = withClosed(log, day, [
    { key: "r/t1", room: "r", kind: "thread", who: [] },
  ]);
  const items = inboxItems(
    {
      waits: [
        {
          book_id: "s",
          ref: "m12",
          thread: "main",
          author: "bruno@example.test",
          author_name: "Bruno",
        },
        { book_id: "s", ref: "u5", thread: "x", author: "bruno@example.test" },
      ],
      mentions: [],
      tasks: [{ book_id: "s", task_id: "9" }],
    },
    "me@example.test",
  );
  log = withClosed(log, day, items);
  expect(rewardSummary(log, day, "r")).toMatchObject({
    threads: 1,
    tasks: 0,
    asks: 0,
  });
  const all = rewardSummary(log, day);
  expect(all).toMatchObject({ threads: 1, tasks: 1, asks: 1 });
  expect(all.who.map((one) => one.name)).toEqual([
    "ana",
    "Claude",
    "vibe",
    "Bruno",
  ]);
  // A new day starts empty, and the streak counts the days at zero in a row.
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
  expect(cityName("São Paulo")).toBe("São Paulo");
  expect(cityName('x" OR 1')).toBeNull();
  expect(cityName(undefined)).toBeNull();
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
  expect([...kv.values()].map((entry) => entry.ttl)).toEqual([172800, 600]);
});

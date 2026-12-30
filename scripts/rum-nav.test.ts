// Navigation timing (web/features/rum/nav.ts), and the sources that a report may have (shared/rum.ts).
import { expect, test } from "bun:test";
import { RUM_NAV_SOURCES } from "../shared/rum";
import { createNavTracker } from "../web/features/rum/nav";

const ROOM = "aaaaaaaaaaaa";

test("a thread's source and its fill, once each", () => {
  let now = 0;
  const out: unknown[] = [];
  const t = createNavTracker({
    skipFirst: false,
    now: () => now,
    afterPaint: (fn) => fn(),
    started() {},
    measured: (kind, src, ms, more) =>
      void out.push([kind, src, ms, more.rows]),
    filled: (src, ms) => void out.push(["fill", src, ms]),
    synced() {},
  });
  t.rendered(ROOM, "main", 60, true);
  out.length = 0;
  t.intent(0);
  now = 20;
  t.rendered(ROOM, "t1", 60, true);
  expect(out).toEqual([
    ["thread", "idb_full", 20, 60],
    ["fill", "idb_full", 20],
  ]);
  out.length = 0;
  t.intent(20);
  now = 30;
  t.rendered(ROOM, "t2", 5, true);
  now = 220;
  t.rendered(ROOM, "t2", 60, true);
  t.rendered(ROOM, "t2", 61, true);
  expect(out).toEqual([
    ["thread", "idb_full", 10, 5],
    ["fill", "idb_full", 200],
  ]);
});

test("the server still takes the sources that an older app sends", () => {
  expect(RUM_NAV_SOURCES).toContain("prefetch_hit");
  expect(RUM_NAV_SOURCES).toContain("prefetch_miss");
});

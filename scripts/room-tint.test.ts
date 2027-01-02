import { Database } from "bun:sqlite";
import { describe, expect, mock, test } from "bun:test";
import { nearestTint, nearestTintOfColors } from "../shared/roomTint";
import type { Env } from "../src/index";
import type { RoomTint } from "../web/features/home/api";
import { shownRoomTint, storedRoomTint } from "../web/features/rooms/iconTint";

// The same stub as the other room tests: one module for every file of a `bun test` run. A room's color from its icon (Pamela, deco.chat thread a2bc8406).
//   bun test scripts/room-tint.test.ts
mock.module("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
  WorkflowEntrypoint: class {},
  env: {},
}));
mock.module("../dist-mcp/index.html", () => ({ default: "" }));

// A flat picture of one color, 4 bytes a pixel.
const flat = (r: number, g: number, b: number, a = 255) =>
  new Uint8ClampedArray(Array.from({ length: 16 }, () => [r, g, b, a]).flat());

test("a saturated color picks the room color with the nearest hue", () => {
  expect(nearestTint(flat(0x16, 0xa3, 0x4a))).toBe("green");
  expect(nearestTint(flat(0x3b, 0x82, 0xf6))).toBe("blue");
  expect(nearestTint(flat(0xf9, 0x73, 0x16))).toBe("orange");
  expect(nearestTint(flat(0xec, 0x48, 0x99))).toBe("pink");
  expect(nearestTint(flat(0xfa, 0xcc, 0x15))).toBe("yellow");
  expect(nearestTint(flat(0x8b, 0x5c, 0xf6))).toBe("purple");
});

test("grey and transparent pixels say nothing", () => {
  expect(nearestTint(flat(128, 128, 128))).toBeNull();
  expect(nearestTint(flat(0x16, 0xa3, 0x4a, 0))).toBeNull();
});

test("chroma weighs more than area: a little strong green beats a lot of pale pink", () => {
  const colors = nearestTintOfColors([
    { hex: "#22c55e", weight: 2 },
    { hex: "#f5e9ee", weight: 6 },
  ]);
  expect(colors).toBe("green");
});

test("the mixed icons of the mock: the color with the most chroma wins", () => {
  // "Produto": two dark blues and a light one. "Financeiro": three oranges.
  expect(
    nearestTintOfColors([
      { hex: "#1e1b4b", weight: 2 },
      { hex: "#3730a3", weight: 2 },
      { hex: "#60a5fa", weight: 4 },
    ]),
  ).toBe("blue");
  expect(
    nearestTintOfColors([
      { hex: "#fdba74", weight: 1 },
      { hex: "#f97316", weight: 1 },
      { hex: "#c2410c", weight: 1 },
    ]),
  ).toBe("orange");
});

describe("the color a room shows", () => {
  const shown = (known: RoomTint, room: { title: string; icon: null }) =>
    shownRoomTint(known, room.title, { icon: room.icon }).peek();

  test("the member's pick wins over the icon's color; an unknown value is no color", () => {
    expect(storedRoomTint("green", "purple")).toBe("green");
    expect(storedRoomTint(null, "purple")).toBe("purple");
    expect(storedRoomTint("teal", "purple")).toBe("purple");
    expect(storedRoomTint(null, "teal")).toBeNull();
    expect(storedRoomTint(null, undefined)).toBeNull();
  });

  test("a known color shows at once; a room with no icon takes its marble's", () => {
    expect(shown("pink", { title: "Loja", icon: null })).toBe("pink");
    const marbled = shown(null, { title: "Loja", icon: null });
    expect(marbled).not.toBeNull();
    expect(shown(null, { title: "Loja", icon: null })).toBe(marbled);
  });
});

test("an icon with no stored color is read once: nothing until then, and then its color in each place that shows it", async () => {
  const real = {
    Image: globalThis.Image,
    createImageBitmap: globalThis.createImageBitmap,
    OffscreenCanvas: globalThis.OffscreenCanvas,
  };
  let loads = 0;
  const pixels = new Uint8ClampedArray(48 * 48 * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([37, 99, 235, 255], i);
  Object.assign(globalThis, {
    Image: class {
      src = "";
      async decode() {
        loads++;
        if (this.src.includes("broken")) throw new Error("no image");
      }
    },
    createImageBitmap: async () => ({ close() {} }),
    OffscreenCanvas: class {
      getContext = () => ({
        drawImage() {},
        getImageData: () => ({ data: pixels }),
      });
    },
  });
  try {
    const shown = (icon: string) => shownRoomTint(null, "Loja", { icon });
    const pill = shown("/icon"),
      broken = shown("/broken");
    expect(pill.peek()).toBeNull();
    // The room's header is a new object at each event of the room: the same icon is the same reading.
    expect(shown("/icon")).toBe(pill);
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(pill.peek()).toBe("blue");
    expect(shown("/icon").peek()).toBe("blue");
    expect(broken.peek()).toBeNull();
    expect(shown("/broken").peek()).toBeNull();
    expect(loads).toBe(2);
  } finally {
    Object.assign(globalThis, real);
  }
});

describe("setRoomIcon keeps the icon's color", () => {
  const png = (tint?: string) => ({
    type: "image/png",
    body: new ArrayBuffer(4),
    tint,
  });
  async function room() {
    const db = new Database(":memory:");
    db.run(
      `CREATE TABLE books (id TEXT PRIMARY KEY, icon INTEGER, icon_tint TEXT)`,
    );
    db.run(`CREATE TABLE members (book_id TEXT, email TEXT)`);
    db.run(
      `CREATE TABLE invites (book_id TEXT, email TEXT, declined_at INTEGER)`,
    );
    db.run(`INSERT INTO books (id) VALUES ('r')`);
    const env = {
      FILES: { put: async () => {}, delete: async () => {} },
      DB: {
        prepare: (sql: string) => ({
          bind: (...values: never[]) => ({
            all: async () => ({ results: db.query(sql).all(...values) }),
            run: async () => db.query(sql).run(...values),
          }),
        }),
      },
    } as unknown as Env;
    const { setRoomIcon } = await import("../src/rooms");
    return {
      set: (image: ReturnType<typeof png> | null) =>
        setRoomIcon(env, "r", image),
      row: () =>
        db.query(`SELECT icon, icon_tint FROM books`).get() as {
          icon: number | null;
          icon_tint: string | null;
        },
    };
  }

  test("a known color is stored; an unknown or missing one clears the last icon's", async () => {
    const { set, row } = await room();
    await set(png("green"));
    expect(row().icon_tint).toBe("green");
    await set(png("url(evil)"));
    expect(row().icon_tint).toBeNull();
    await set(png("blue"));
    await set(png());
    expect(row().icon_tint).toBeNull();
    expect(row().icon).toBeNumber();
  });

  test("removing the icon removes its color", async () => {
    const { set, row } = await room();
    await set(png("green"));
    await set(null);
    expect(row()).toEqual({ icon: null, icon_tint: null });
  });
});

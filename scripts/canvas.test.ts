// The doc canvas's scene model and layout (shared/canvas.ts, chat-ux chat.doc-canvas).
//   bun test scripts/canvas.test.ts
import { describe, expect, test } from "bun:test";
import {
  CANVAS_MAX_BATCH,
  CANVAS_MAX_ELEMENTS,
  type CanvasElement,
  canvasElements,
  claudeColors,
  deleteIds,
  drawElements,
  edgePoint,
  layoutBoxes,
} from "../shared/canvas";

const draw = (
  current: CanvasElement[],
  elements: unknown,
  layout?: string,
) => {
  const r = drawElements(current, elements, layout, "ana@x.com", 1000, "claude");
  if ("error" in r) throw new Error(r.error);
  return r.elements;
};
const box = (id: string, x: number, y: number): CanvasElement => ({
  id,
  type: "rect",
  x,
  y,
  w: 160,
  h: 64,
  z: 1,
  by: "ana@x.com",
  at: 1,
});
const onGrid = (e: CanvasElement) => e.x % 8 === 0 && e.y % 8 === 0;
const overlap = (a: CanvasElement, b: CanvasElement) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("canvas_draw", () => {
  test("a flow with arrows goes left to right on the 8 px grid, no overlaps", () => {
    const out = draw([], [
      { id: "a", type: "rect", text: "Onboarding" },
      { id: "b", type: "rect", text: "Canvas" },
      { id: "g", type: "ellipse", text: "Meta Q1" },
      { id: "a1", type: "arrow", from: "a", to: "g" },
      { id: "a2", type: "arrow", from: "b", to: "g" },
    ]);
    const get = (id: string) => out.find((e) => e.id === id)!;
    expect(out.filter((e) => e.type !== "arrow").every(onGrid)).toBe(true);
    expect(get("g").x).toBeGreaterThan(get("a").x + get("a").w);
    expect(get("a").x).toBe(get("b").x);
    expect(overlap(get("a"), get("b"))).toBe(false);
    // The arrow's target sits between its two sources.
    const mid = (e: CanvasElement) => e.y + e.h / 2;
    expect(mid(get("g"))).toBeGreaterThan(mid(get("a")));
    expect(mid(get("g"))).toBeLessThan(mid(get("b")));
  });

  test("flow-tb stacks the levels top to bottom", () => {
    const out = draw(
      [],
      [
        { id: "a", type: "rect" },
        { id: "b", type: "rect" },
        { id: "ab", type: "arrow", from: "a", to: "b" },
      ],
      "flow-tb",
    );
    const [a, b] = ["a", "b"].map((id) => out.find((e) => e.id === id)!);
    expect(b!.y).toBeGreaterThan(a!.y + a!.h);
    expect(a!.x).toBe(b!.x);
  });

  test("grid and radial keep every box apart", () => {
    const items = Array.from({ length: 7 }, (_, i) => ({
      id: `n${i}`,
      type: "rect",
      text: `item ${i}`,
    }));
    for (const layout of ["grid", "radial"]) {
      const out = draw([], items, layout);
      for (const a of out)
        for (const b of out) if (a !== b) expect(overlap(a, b)).toBe(false);
      expect(out.every(onGrid)).toBe(true);
    }
  });

  test("radial puts the box with the most arrows in the middle", () => {
    const out = draw(
      [],
      [
        { id: "x", type: "rect" },
        { id: "hub", type: "ellipse" },
        { id: "y", type: "rect" },
        { id: "z", type: "rect" },
        { id: "1", type: "arrow", from: "hub", to: "x" },
        { id: "2", type: "arrow", from: "hub", to: "y" },
        { id: "3", type: "arrow", from: "hub", to: "z" },
      ],
      "radial",
    );
    const c = (id: string) => {
      const e = out.find((e) => e.id === id)!;
      return { x: e.x + e.w / 2, y: e.y + e.h / 2 };
    };
    const hub = c("hub");
    const r = ["x", "y", "z"].map((id) =>
      Math.hypot(c(id).x - hub.x, c(id).y - hub.y),
    );
    expect(Math.max(...r) - Math.min(...r)).toBeLessThan(16);
  });

  test("a new block goes to the right of what is there; given x/y stay", () => {
    const out = draw(
      [box("old", 0, 0)],
      [
        { id: "n", type: "rect" },
        { id: "fixed", type: "text", text: "hi", x: 13, y: -7 },
      ],
    );
    const n = out.find((e) => e.id === "n")!;
    expect(n.x).toBeGreaterThanOrEqual(160 + 80);
    expect(out.find((e) => e.id === "fixed")).toMatchObject({ x: 13, y: -7 });
  });

  test("replacing an element keeps the fields that did not come", () => {
    const old = { ...box("a", 40, 48), text: "old", color: "blue" as const };
    const [a] = draw([old], [{ id: "a", text: "new" }]);
    expect(a).toMatchObject({ x: 40, y: 48, type: "rect", text: "new", color: "blue" });
    expect(a!.agent).toBe("claude");
  });

  test("the text sets a larger size", () => {
    const [a] = draw([], [{ id: "a", type: "rect", text: "a much longer label than fits" }]);
    expect(a!.w).toBeGreaterThan(160);
    expect(a!.w % 8).toBe(0);
  });

  test("new elements go on top", () => {
    const out = draw([{ ...box("a", 0, 0), z: 5 }], [{ id: "b", type: "rect" }]);
    expect(out[0]!.z).toBe(6);
  });

  test("errors: all or none", () => {
    const err = (elements: unknown, layout?: string) =>
      drawElements([], elements, layout, "a", 1);
    expect(err([])).toHaveProperty("error");
    expect(err([{ id: "a", type: "star" }])).toHaveProperty("error");
    expect(err([{ id: "a b", type: "rect" }])).toHaveProperty("error");
    expect(err([{ id: "x", type: "arrow", from: "a", to: "b" }])).toHaveProperty(
      "error",
    );
    expect(err([{ id: "a", type: "rect", color: "#f00" }])).toHaveProperty("error");
    expect(err([{ id: "a", type: "rect" }], "spiral")).toHaveProperty("error");
    expect(
      err(Array.from({ length: CANVAS_MAX_BATCH + 1 }, (_, i) => ({ id: `${i}`, type: "rect" }))),
    ).toHaveProperty("error");
    const full = Array.from({ length: CANVAS_MAX_ELEMENTS }, (_, i) => box(`b${i}`, i, 0));
    expect(drawElements(full, [{ id: "one-more", type: "rect" }], undefined, "a", 1)).toHaveProperty(
      "error",
    );
    // Replacing one of them is fine.
    expect(drawElements(full, [{ id: "b0", text: "x" }], undefined, "a", 1)).toHaveProperty(
      "elements",
    );
  });
});

describe("the scene", () => {
  test("deleting a box takes its arrows", () => {
    const arrow: CanvasElement = { ...box("ab", 0, 0), type: "arrow", from: "a", to: "b" };
    expect(deleteIds([box("a", 0, 0), box("b", 200, 0), arrow], ["a"]).sort()).toEqual([
      "a",
      "ab",
    ]);
    expect(deleteIds([box("a", 0, 0)], ["nope"])).toEqual([]);
  });

  test("a Y.Map's values that do not parse are dropped; the rest by z", () => {
    const out = canvasElements([
      { ...box("b", 0, 0), z: 2 },
      { id: "bad" },
      "junk",
      { ...box("a", 0, 0), z: 1 },
    ]);
    expect(out.map((e) => e.id)).toEqual(["a", "b"]);
  });

  test("an arrow touches the edge of a box and of an ellipse", () => {
    expect(edgePoint({ x: 0, y: 0, w: 100, h: 50 }, { x: 500, y: 25 })).toEqual({ x: 100, y: 25 });
    const p = edgePoint({ x: 0, y: 0, w: 100, h: 100, type: "ellipse" }, { x: 50, y: 500 });
    expect(p.x).toBeCloseTo(50);
    expect(p.y).toBeCloseTo(100);
  });

  test("two Claudes get two colors, the same for every viewer", () => {
    const els = [
      { ...box("a", 0, 0), agent: "claude", by: "ana@x.com" },
      { ...box("b", 0, 0), agent: "claude", by: "bia@x.com", at: 2 },
    ];
    const one = claudeColors(els),
      two = claudeColors([...els].reverse());
    expect(new Set(one.values()).size).toBe(2);
    expect(Object.fromEntries(one)).toEqual(Object.fromEntries(two));
  });

  test("layout of nothing is nothing", () => {
    expect(layoutBoxes([], [], "grid", { x: 0, y: 0 }).size).toBe(0);
  });
});

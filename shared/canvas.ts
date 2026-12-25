// The canvas of a doc (chat-ux chat.doc-canvas, Gui 25/12, option B): boxes, circles, texts and arrows bound to ids,
// in the same Y.Doc as the doc's markdown (a Y.Map "canvas" on the DocRoom: one key per element id, the whole element
// as JSON). The Book keeps a JSON copy (meta `canvas:<epic>`). Agents write with canvas_draw; elements that come
// without x/y get an automatic layout on an 8 px grid. Model, limits and per-Claude colors come from #607.
// Browser-safe: zod/mini only.
import * as z from "zod/mini";

export const CANVAS_TYPES = ["rect", "ellipse", "text", "arrow"] as const;
export type CanvasType = (typeof CANVAS_TYPES)[number];
/** Theme tokens, not hex: each surface maps them to its light and dark palette. */
export const CANVAS_COLORS = [
  "fg",
  "muted",
  "blue",
  "violet",
  "green",
  "orange",
  "red",
  "teal",
] as const;
export type CanvasColor = (typeof CANVAS_COLORS)[number];
export const CANVAS_LAYOUTS = ["flow-lr", "flow-tb", "grid", "radial"] as const;
export type CanvasLayout = (typeof CANVAS_LAYOUTS)[number];
export const CANVAS_MAX_ELEMENTS = 300;
/** canvas_draw: at most this many elements in one call. */
export const CANVAS_MAX_BATCH = 50;
export const CANVAS_MAX_TEXT = 2000;
export const CANVAS_MAX_COORD = 100_000;
export const CANVAS_GRID = 8;
const GAP_X = 64,
  GAP_Y = 32;

export const CanvasElementSchema = z.object({
  id: z.string().check(z.regex(/^[\w-]{1,40}$/)),
  type: z.enum(CANVAS_TYPES),
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
  text: z.optional(z.string()),
  size: z.optional(z.number()),
  from: z.optional(z.string()),
  to: z.optional(z.string()),
  color: z.optional(z.enum(CANVAS_COLORS)),
  z: z.number(),
  by: z.string(),
  agent: z.optional(z.string()),
  at: z.number(),
});
export type CanvasElement = z.infer<typeof CanvasElementSchema>;
export type CanvasBox = { x: number; y: number; w: number; h: number };

/** The Book's copy: "" = the room's doc, else an epic's id. */
export const canvasKey = (epic?: string) => `canvas:${epic ?? ""}`;

/** The elements of a Y.Map's values (or the Book's copy): anything that does not parse is dropped, never drawn. */
export function canvasElements(values: Iterable<unknown>): CanvasElement[] {
  const out: CanvasElement[] = [];
  for (const value of values) {
    const parsed = CanvasElementSchema.safeParse(value);
    if (parsed.success) out.push(parsed.data);
  }
  return out.sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
}

export const snap = (v: number) => Math.round(v / CANVAS_GRID) * CANVAS_GRID;
const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));
const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? Math.round(v) : undefined;
const coord = (v: unknown) => {
  const n = num(v);
  return n === undefined
    ? undefined
    : clamp(n, -CANVAS_MAX_COORD, CANVAS_MAX_COORD);
};

/** A new element's size: the defaults, or larger so its text fits (≈0.6 em a character, 1.3 em a line). */
export function defaultSize(
  type: CanvasType,
  text = "",
  size = 14,
): { w: number; h: number } {
  const lines = text ? text.split("\n") : [];
  const longest = Math.max(0, ...lines.map((l) => l.length));
  const textW = longest * size * 0.6,
    textH = lines.length * size * 1.3;
  const pad = type === "text" ? 8 : type === "ellipse" ? 48 : 32;
  const base =
    type === "rect"
      ? { w: 160, h: 64 }
      : type === "ellipse"
        ? { w: 144, h: 96 }
        : type === "text"
          ? { w: 200, h: 32 }
          : { w: 0, h: 0 };
  if (type === "arrow") return base;
  return {
    w: Math.max(base.w, Math.ceil((textW + pad) / CANVAS_GRID) * CANVAS_GRID),
    h: Math.max(base.h, Math.ceil((textH + pad) / CANVAS_GRID) * CANVAS_GRID),
  };
}

type Input = Record<string, unknown>;
const isInput = (v: unknown): v is Input =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * canvas_draw: create or replace up to CANVAS_MAX_BATCH elements by id, all or none. A field missing on an element
 * that exists keeps its value. New boxes without x/y are laid out by `layout` (flow-lr when the call has arrows between
 * its elements, else grid), to the right of what the canvas already has. Answers the elements to write (whole), or an
 * error for the agent.
 */
export function drawElements(
  current: readonly CanvasElement[],
  inputs: unknown,
  layout: unknown,
  by: string,
  now: number,
  agent?: string,
): { elements: CanvasElement[] } | { error: string } {
  if (!Array.isArray(inputs) || !inputs.length)
    return { error: "elements: a non-empty array" };
  if (inputs.length > CANVAS_MAX_BATCH)
    return { error: `at most ${CANVAS_MAX_BATCH} elements in one call` };
  if (
    layout !== undefined &&
    layout !== "" &&
    !(CANVAS_LAYOUTS as readonly unknown[]).includes(layout)
  )
    return { error: `layout must be one of ${CANVAS_LAYOUTS.join(", ")}` };
  const byId = new Map(current.map((e) => [e.id, e]));
  let top = Math.max(0, ...current.map((e) => e.z));
  const out = new Map<string, CanvasElement>();
  const auto: string[] = [];
  for (const [i, raw] of inputs.entries()) {
    const fail = (why: string) => ({ error: `elements[${i}]: ${why}` });
    if (!isInput(raw)) return fail("an object");
    const id =
      typeof raw.id === "string" && raw.id.trim()
        ? raw.id.trim()
        : `e${now.toString(36)}${i}`;
    if (!/^[\w-]{1,40}$/.test(id))
      return fail("id: 1 to 40 letters, digits, _ or -");
    if (out.has(id)) return fail(`id ${id} twice in one call`);
    const old = byId.get(id);
    const type = raw.type ?? old?.type;
    if (!(CANVAS_TYPES as readonly unknown[]).includes(type))
      return fail(`type must be one of ${CANVAS_TYPES.join(", ")}`);
    const t = type as CanvasType;
    const label: unknown = raw["text"]; // raw-text: a canvas label from a tool's input, checked here
    if (label !== undefined && typeof label !== "string")
      return fail("text: a string");
    const text = (label as string | undefined) ?? old?.text;
    if (text && text.length > CANVAS_MAX_TEXT)
      return fail(`text is longer than ${CANVAS_MAX_TEXT} characters`);
    if (
      raw.color !== undefined &&
      raw.color !== null &&
      !(CANVAS_COLORS as readonly unknown[]).includes(raw.color)
    )
      return fail(`color must be one of ${CANVAS_COLORS.join(", ")}`);
    const color =
      raw.color === null
        ? undefined
        : ((raw.color as CanvasColor | undefined) ?? old?.color);
    const size =
      num(raw.size) !== undefined ? clamp(num(raw.size)!, 12, 48) : old?.size;
    const from =
      t === "arrow"
        ? typeof raw.from === "string"
          ? raw.from
          : old?.from
        : undefined;
    const to =
      t === "arrow"
        ? typeof raw.to === "string"
          ? raw.to
          : old?.to
        : undefined;
    if (t === "arrow" && (!from || !to))
      return fail("an arrow needs from and to (element ids)");
    const fit = defaultSize(t, text, size ?? 14);
    const w = clamp(num(raw.w) ?? old?.w ?? fit.w, t === "arrow" ? 0 : 8, 4000);
    const h = clamp(num(raw.h) ?? old?.h ?? fit.h, t === "arrow" ? 0 : 8, 4000);
    const x = coord(raw.x) ?? old?.x,
      y = coord(raw.y) ?? old?.y;
    if (t !== "arrow" && (x === undefined || y === undefined)) auto.push(id);
    out.set(id, {
      id,
      type: t,
      x: x ?? 0,
      y: y ?? 0,
      w,
      h,
      ...(text ? { text } : {}),
      ...(size !== undefined ? { size } : {}),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      ...(color ? { color } : {}),
      z: num(raw.z) ?? old?.z ?? ++top,
      by,
      ...(agent ? { agent } : {}),
      at: now,
    });
  }
  const merged = new Map([...byId, ...out]);
  if (merged.size > CANVAS_MAX_ELEMENTS)
    return {
      error: `the canvas would have ${merged.size} elements (at most ${CANVAS_MAX_ELEMENTS}): delete some first`,
    };
  for (const e of out.values())
    if (e.type === "arrow") {
      for (const end of [e.from!, e.to!]) {
        const target = merged.get(end);
        if (!target) return { error: `arrow ${e.id}: no element ${end}` };
        if (target.type === "arrow")
          return { error: `arrow ${e.id}: ${end} is an arrow` };
      }
      if (e.from === e.to)
        return { error: `arrow ${e.id}: from and to are the same` };
    }
  if (auto.length) {
    const edges = [...merged.values()]
      .filter((e) => e.type === "arrow")
      .map((e) => [e.from!, e.to!] as const);
    const autoSet = new Set(auto);
    const kind: CanvasLayout =
      (layout as CanvasLayout) ||
      (edges.some(([a, b]) => autoSet.has(a) && autoSet.has(b))
        ? "flow-lr"
        : "grid");
    const placed = [...merged.values()].filter(
      (e) => e.type !== "arrow" && !autoSet.has(e.id),
    );
    const places = layoutBoxes(
      auto.map((id) => out.get(id)!),
      edges,
      kind,
      originRightOf(placed),
    );
    for (const [id, p] of places) {
      const e = out.get(id)!;
      out.set(id, { ...e, x: p.x, y: p.y });
    }
  }
  return { elements: [...out.values()] };
}

/** canvas_delete and a person's delete: these ids and every arrow bound to one of them. */
export function deleteIds(
  current: readonly CanvasElement[],
  ids: readonly string[],
): string[] {
  const gone = new Set(ids.filter((id) => current.some((e) => e.id === id)));
  for (const e of current)
    if (e.type === "arrow" && (gone.has(e.from!) || gone.has(e.to!)))
      gone.add(e.id);
  return [...gone];
}

/** Where an automatic block starts: 80 px right of what is there, aligned with its top; else 0, 0. */
export function originRightOf(boxes: readonly CanvasBox[]): {
  x: number;
  y: number;
} {
  if (!boxes.length) return { x: 0, y: 0 };
  return {
    x: snap(Math.max(...boxes.map((b) => b.x + b.w)) + 80),
    y: snap(Math.min(...boxes.map((b) => b.y))),
  };
}

/**
 * The automatic layouts, every corner on the 8 px grid. flow-lr/flow-tb: one column (row) per level along the arrows,
 * each centered on the tallest (widest); grid: ⌈√n⌉ columns of the largest cell; radial: the box with the most arrows in
 * the middle, the rest on a circle that keeps them apart.
 */
export function layoutBoxes(
  boxes: readonly { id: string; w: number; h: number }[],
  edges: readonly (readonly [string, string])[],
  kind: CanvasLayout,
  origin: { x: number; y: number },
): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  if (!boxes.length) return out;
  const ids = new Set(boxes.map((b) => b.id));
  const inner = edges.filter(([a, b]) => ids.has(a) && ids.has(b) && a !== b);
  const put = (id: string, x: number, y: number) =>
    out.set(id, { x: snap(x), y: snap(y) });
  if (kind === "grid") {
    const cols = Math.ceil(Math.sqrt(boxes.length));
    const cw = Math.max(...boxes.map((b) => b.w)),
      ch = Math.max(...boxes.map((b) => b.h));
    boxes.forEach((b, i) =>
      put(
        b.id,
        origin.x + (i % cols) * (cw + GAP_X) + (cw - b.w) / 2,
        origin.y + Math.floor(i / cols) * (ch + GAP_Y) + (ch - b.h) / 2,
      ),
    );
    return out;
  }
  if (kind === "radial") {
    const degree = (id: string) =>
      inner.filter(([a, b]) => a === id || b === id).length;
    const hub = boxes.reduce((best, b) =>
      degree(b.id) > degree(best.id) ? b : best,
    );
    const rest = boxes.filter((b) => b !== hub);
    const big = Math.max(...rest.map((b) => Math.hypot(b.w, b.h)), 0);
    const r = Math.max(
      Math.hypot(hub.w, hub.h) / 2 + big / 2 + GAP_X,
      (rest.length * (big + GAP_Y)) / (2 * Math.PI),
    );
    const cx = origin.x + r + big / 2,
      cy = origin.y + r + big / 2;
    put(hub.id, cx - hub.w / 2, cy - hub.h / 2);
    rest.forEach((b, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / rest.length;
      put(b.id, cx + r * Math.cos(a) - b.w / 2, cy + r * Math.sin(a) - b.h / 2);
    });
    return out;
  }
  // flow: a box's level is the longest chain of arrows that reaches it (cycles stop after n rounds).
  const level = new Map(boxes.map((b) => [b.id, 0]));
  for (let round = 0; round < boxes.length; round++) {
    let changed = false;
    for (const [a, b] of inner)
      if (
        level.get(b)! < level.get(a)! + 1 &&
        level.get(a)! + 1 < boxes.length
      ) {
        level.set(b, level.get(a)! + 1);
        changed = true;
      }
    if (!changed) break;
  }
  const columns: (typeof boxes)[number][][] = [];
  for (const b of boxes) (columns[level.get(b.id)!] ??= []).push(b);
  const lr = kind === "flow-lr";
  // Along = the flow's direction, across = the stack in one level.
  const along = (b: { w: number; h: number }) => (lr ? b.w : b.h);
  const across = (b: { w: number; h: number }) => (lr ? b.h : b.w);
  const gapAlong = lr ? GAP_X : GAP_Y * 2,
    gapAcross = lr ? GAP_Y : GAP_X / 2;
  const span = (col: (typeof boxes)[number][]) =>
    col.reduce((s, b) => s + across(b), 0) + (col.length - 1) * gapAcross;
  const widest = Math.max(...columns.filter(Boolean).map(span));
  let pos = 0;
  for (const col of columns) {
    if (!col) continue;
    const thick = Math.max(...col.map(along));
    let at = (widest - span(col)) / 2;
    for (const b of col) {
      const a = pos + (thick - along(b)) / 2;
      if (lr) put(b.id, origin.x + a, origin.y + at);
      else put(b.id, origin.x + at, origin.y + a);
      at += across(b) + gapAcross;
    }
    pos += thick + gapAlong;
  }
  return out;
}

/** Where an arrow touches a box: from its center toward `toward`, on the rectangle's or the ellipse's edge. */
export function edgePoint(
  b: CanvasBox & { type?: string },
  toward: { x: number; y: number },
): { x: number; y: number } {
  const cx = b.x + b.w / 2,
    cy = b.y + b.h / 2,
    dx = toward.x - cx,
    dy = toward.y - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  if (b.type === "ellipse") {
    const a = b.w / 2 || 1,
      c = b.h / 2 || 1,
      t = 1 / Math.sqrt((dx * dx) / (a * a) + (dy * dy) / (c * c));
    return { x: cx + dx * t, y: cy + dy * t };
  }
  const s = Math.min(
    dx ? Math.abs(b.w / 2 / dx) : Infinity,
    dy ? Math.abs(b.h / 2 / dy) : Infinity,
  );
  return { x: cx + dx * s, y: cy + dy * s };
}

/** Each Claude's color on a canvas (#607, Gui #6627): fixed by its person and @name; when another Claude on the same
 *  canvas got there first with that color, the next free one. "First" is each Claude's oldest element, so every viewer
 *  sees the same colors. Answers an index into the surface's palette, by `by/agent`. */
export const claudeKey = (e: { by: string; agent?: string }) =>
  `${e.by}/${e.agent || "claude"}`;
export function claudeColors(
  elements: readonly CanvasElement[],
  colors = 6,
): Map<string, number> {
  const first = new Map<string, number>();
  for (const e of elements)
    if (e.agent)
      first.set(
        claudeKey(e),
        Math.min(first.get(claudeKey(e)) ?? Infinity, e.at),
      );
  const out = new Map<string, number>(),
    taken = new Set<number>();
  for (const [key] of [...first].sort((a, b) => a[1] - b[1])) {
    // FNV-1a and a final mix: emails share their domain.
    let hash = 2166136261;
    for (const char of key)
      hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b) >>> 0;
    let index = ((hash ^ (hash >>> 16)) >>> 0) % colors;
    for (let step = 0; step < colors && taken.has(index); step++)
      index = (index + 1) % colors;
    taken.add(index);
    if (taken.size >= colors) taken.clear();
    out.set(key, index);
  }
  return out;
}

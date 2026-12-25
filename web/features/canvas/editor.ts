// The doc canvas's editor (chat-ux chat.doc-canvas): an SVG board on the doc's Y.Map("canvas"), framework-free so the
// same file runs in the web panel (CanvasPane.svelte) and in the iOS/Android WebViews (bundle.ts → canvas-editor.js).
// The host draws the chrome (tools, zoom) and calls this API. Colors are the theme's custom properties (--vb-*), with
// the light value as fallback for a host that has none. No CSS is written here: SVG attributes and Tailwind classes.
import * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import {
  CANVAS_MAX_ELEMENTS,
  CANVAS_MAX_TEXT,
  type CanvasColor,
  type CanvasElement,
  canvasElements,
  claudeColors,
  claudeKey,
  defaultSize,
  deleteIds,
  edgePoint,
  snap,
} from "../../../shared/canvas";

export type CanvasTool =
  "hand" | "select" | "rect" | "ellipse" | "arrow" | "text";
export type CanvasEditorState = {
  tool: CanvasTool;
  zoom: number;
  selected: number;
  count: number;
  canUndo: boolean;
  canRedo: boolean;
};
export type CanvasEditorOptions = {
  doc: Y.Doc;
  awareness?: Awareness;
  /** Who writes: the person's id (email), saved on each element they change. */
  by: string;
  /** Your name and cursor color for the others (awareness `user`, as the doc editor). */
  name?: string;
  color?: string;
  /** "Canvas", for screen readers. */
  label?: string;
  onState?(state: CanvasEditorState): void;
};
export type CanvasEditor = {
  setTool(tool: CanvasTool): void;
  zoomBy(factor: number): void;
  fit(): void;
  undo(): void;
  redo(): void;
  deleteSelection(): void;
  state(): CanvasEditorState;
  destroy(): void;
};

const NS = "http://www.w3.org/2000/svg";
const LOCAL = "canvas-local";
const v = (name: string, fallback: string) => `var(--vb-${name}, ${fallback})`;
const TOKENS: Record<CanvasColor, string> = {
  fg: v("foreground", "#0a0a09"),
  muted: v("muted-foreground", "#676664"),
  blue: v("link", "#216bf2"),
  violet: v("special", "#6f5fe0"),
  green: v("success", "#009a41"),
  orange: v("warning", "#c56e00"),
  red: v("destructive", "#df2225"),
  teal: v("team-2", "#14857a"),
};
/** Each Claude's color when it gives none (shared/canvas.ts claudeColors picks the index). */
const CLAUDE: readonly CanvasColor[] = [
  "violet",
  "blue",
  "teal",
  "orange",
  "green",
  "red",
];
const CARD = v("card", "#fffffd"),
  FG = TOKENS.fg,
  SEL = TOKENS.blue,
  GRID = v("border", "#edecea");
const MIN_ZOOM = 0.1,
  MAX_ZOOM = 4;

type View = { x: number; y: number; z: number };
type Point = { x: number; y: number };
type Drag =
  | { k: "pan"; sx: number; sy: number; view: View }
  | { k: "move"; from: Point; orig: Map<string, Point>; moved: boolean }
  | { k: "marquee"; from: Point; to: Point; base: Set<string> }
  | { k: "new"; from: Point; id: string }
  | { k: "arrow"; from: string; to: Point };
type Peer = { name: string; color: string; at: Point | null; sel: string[] };

const el = <K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
  parent?: Element,
): SVGElementTagNameMap[K] => {
  const node = document.createElementNS(NS, tag);
  for (const k in attrs) node.setAttribute(k, String(attrs[k]));
  parent?.append(node);
  return node;
};
const newId = () => `p${Math.random().toString(36).slice(2, 10)}`;
const safeColor = (c: unknown) =>
  typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c : "#30bced";
const safeName = (n: unknown) =>
  (typeof n === "string"
    ? n.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 40)
    : "") || "Anonymous";

export function mountCanvasEditor(
  host: HTMLElement,
  options: CanvasEditorOptions,
): CanvasEditor {
  const { doc, awareness } = options;
  const map = doc.getMap<unknown>("canvas");
  const undo = new Y.UndoManager(map, { trackedOrigins: new Set([LOCAL]) });
  let elements: CanvasElement[] = canvasElements(map.values());
  let byId = new Map(elements.map((e) => [e.id, e]));
  let tool: CanvasTool = "select";
  let view: View = { x: -40, y: -40, z: 1 };
  let selected = new Set<string>();
  let drag: Drag | null = null;
  let editing: string | null = null;
  let fitted = false;
  const pointers = new Map<number, Point>();
  let pinch: { dist: number; mid: Point; view: View } | null = null;

  const svg = el("svg", {
    class: "block h-full w-full touch-none select-none outline-none",
    role: "application",
    "data-canvas-board": "",
    "aria-label": options.label ?? "Canvas",
    tabindex: 0,
  });
  const defs = el("defs", {}, svg);
  const pattern = el(
    "pattern",
    {
      id: `cv-dots-${doc.clientID}`,
      width: 24,
      height: 24,
      patternUnits: "userSpaceOnUse",
    },
    defs,
  );
  el("circle", { cx: 1, cy: 1, r: 1, fill: GRID }, pattern);
  el(
    "rect",
    { width: "100%", height: "100%", fill: `url(#cv-dots-${doc.clientID})` },
    svg,
  );
  const scene = el("g", {}, svg);
  const overlay = el("g", {}, svg);
  // The inline text editor: its own layer, which draw() moves but never empties (a removed textarea loses focus).
  const editLayer = el("g", {}, svg);
  host.append(svg);

  const emit = () =>
    options.onState?.({
      tool,
      zoom: view.z,
      selected: selected.size,
      count: elements.length,
      canUndo: undo.undoStack.length > 0,
      canRedo: undo.redoStack.length > 0,
    });

  const write = (fn: () => void) => doc.transact(fn, LOCAL);
  const put = (e: CanvasElement) =>
    map.set(e.id, { ...e, by: options.by, at: Date.now() });
  const topZ = () => Math.max(0, ...elements.map((e) => e.z));
  const boxes = () => elements.filter((e) => e.type !== "arrow");

  const toWorld = (clientX: number, clientY: number): Point => {
    const r = svg.getBoundingClientRect();
    return {
      x: (clientX - r.left) / view.z + view.x,
      y: (clientY - r.top) / view.z + view.y,
    };
  };
  const center = (e: CanvasElement) => ({ x: e.x + e.w / 2, y: e.y + e.h / 2 });

  function colorOf(e: CanvasElement, palette: Map<string, number>): string {
    if (e.color) return TOKENS[e.color];
    if (e.agent)
      return TOKENS[CLAUDE[(palette.get(claudeKey(e)) ?? 0) % CLAUDE.length]!];
    return e.type === "text" ? FG : TOKENS.fg;
  }

  function label(parent: Element, e: CanvasElement, color: string) {
    const lines = (e.text ?? "").split("\n");
    const size = e.size ?? 14;
    const lead = size * 1.3;
    const box = e.type !== "text";
    const t = el(
      "text",
      {
        x: box ? e.x + e.w / 2 : e.x,
        y: box ? e.y + e.h / 2 - ((lines.length - 1) * lead) / 2 : e.y + size,
        "text-anchor": box ? "middle" : "start",
        "dominant-baseline": box ? "central" : "auto",
        fill: color,
        "font-size": size,
        "font-weight": size >= 20 ? 600 : 500,
        "font-family": "inherit",
      },
      parent,
    );
    lines.forEach((line, i) => {
      const span = el(
        "tspan",
        { x: box ? e.x + e.w / 2 : e.x, dy: i ? lead : 0 },
        t,
      );
      span.textContent = line || " ";
    });
  }

  function arrowPath(
    parent: Element,
    a: Point,
    b: Point,
    color: string,
    width = 1.8,
  ) {
    el(
      "path",
      {
        d: `M${a.x} ${a.y}L${b.x} ${b.y}`,
        stroke: color,
        "stroke-width": width,
        fill: "none",
      },
      parent,
    );
    const ang = Math.atan2(b.y - a.y, b.x - a.x),
      s = 9;
    const p1 = {
      x: b.x - s * Math.cos(ang - 0.45),
      y: b.y - s * Math.sin(ang - 0.45),
    };
    const p2 = {
      x: b.x - s * Math.cos(ang + 0.45),
      y: b.y - s * Math.sin(ang + 0.45),
    };
    el(
      "path",
      {
        d: `M${p1.x} ${p1.y}L${b.x} ${b.y}L${p2.x} ${p2.y}`,
        stroke: color,
        "stroke-width": width,
        fill: "none",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      },
      parent,
    );
  }

  function bbox(list: CanvasElement[]) {
    const x0 = Math.min(...list.map((e) => e.x)),
      y0 = Math.min(...list.map((e) => e.y)),
      x1 = Math.max(...list.map((e) => e.x + e.w)),
      y1 = Math.max(...list.map((e) => e.y + e.h));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  function peers(): Peer[] {
    if (!awareness) return [];
    const out: Peer[] = [];
    for (const [id, state] of awareness.getStates()) {
      if (id === awareness.clientID || !state || typeof state !== "object")
        continue;
      const s = state as Record<string, unknown>;
      const user = (s.user ?? {}) as Record<string, unknown>;
      const c = s.canvas as Record<string, unknown> | null | undefined;
      if (!c || typeof c !== "object") continue;
      const at =
        typeof c.x === "number" &&
        typeof c.y === "number" &&
        Number.isFinite(c.x + c.y)
          ? { x: c.x, y: c.y }
          : null;
      const sel = Array.isArray(c.sel)
        ? c.sel
            .filter((x): x is string => typeof x === "string")
            .slice(0, CANVAS_MAX_ELEMENTS)
        : [];
      out.push({
        name: safeName(user.name),
        color: safeColor(user.color),
        at,
        sel,
      });
    }
    return out;
  }

  let frame = 0;
  const render = () => {
    if (!frame) frame = requestAnimationFrame(draw);
  };
  function draw() {
    frame = 0;
    scene.setAttribute(
      "transform",
      `translate(${-view.x * view.z} ${-view.y * view.z}) scale(${view.z})`,
    );
    overlay.setAttribute("transform", scene.getAttribute("transform")!);
    editLayer.setAttribute("transform", scene.getAttribute("transform")!);
    const step = 24 * view.z;
    pattern.setAttribute("width", String(step));
    pattern.setAttribute("height", String(step));
    pattern.setAttribute("x", String((-view.x * view.z) % step));
    pattern.setAttribute("y", String((-view.y * view.z) % step));
    scene.replaceChildren();
    overlay.replaceChildren();
    const palette = claudeColors(elements, CLAUDE.length);
    const hair = 1 / view.z;
    for (const e of elements) {
      const g = el("g", { "data-id": e.id }, scene);
      const color = colorOf(e, palette);
      if (e.type === "arrow") {
        const a = byId.get(e.from!),
          b = byId.get(e.to!);
        if (!a || !b) continue;
        const p = edgePoint(a, center(b)),
          q = edgePoint(b, center(a));
        el(
          "path",
          {
            d: `M${p.x} ${p.y}L${q.x} ${q.y}`,
            stroke: "transparent",
            "stroke-width": 14,
            fill: "none",
          },
          g,
        );
        arrowPath(g, p, q, color, selected.has(e.id) ? 2.6 : 1.8);
        continue;
      }
      if (e.type === "rect")
        el(
          "rect",
          {
            x: e.x,
            y: e.y,
            width: e.w,
            height: e.h,
            rx: 12,
            fill: CARD,
            stroke: color,
            "stroke-width": 1.8,
          },
          g,
        );
      else if (e.type === "ellipse")
        el(
          "ellipse",
          {
            cx: e.x + e.w / 2,
            cy: e.y + e.h / 2,
            rx: e.w / 2,
            ry: e.h / 2,
            fill: CARD,
            stroke: color,
            "stroke-width": 1.8,
          },
          g,
        );
      else
        el(
          "rect",
          { x: e.x, y: e.y, width: e.w, height: e.h, fill: "transparent" },
          g,
        );
      if (editing !== e.id)
        label(g, e, e.type === "text" ? (e.color ? color : FG) : FG);
      if (selected.has(e.id))
        el(
          "rect",
          {
            x: e.x - 4,
            y: e.y - 4,
            width: e.w + 8,
            height: e.h + 8,
            rx: 14,
            fill: "none",
            stroke: SEL,
            "stroke-width": 1.2 * hair,
            "stroke-dasharray": `${4 * hair} ${3 * hair}`,
          },
          overlay,
        );
    }
    const chosen = elements.filter(
      (e) => selected.has(e.id) && e.type !== "arrow",
    );
    if (chosen.length > 1) {
      const b = bbox(chosen);
      el(
        "rect",
        {
          x: b.x - 10,
          y: b.y - 10,
          width: b.w + 20,
          height: b.h + 20,
          fill: SEL,
          "fill-opacity": 0.05,
          stroke: SEL,
          "stroke-width": 1.2 * hair,
        },
        overlay,
      );
    }
    for (const p of peers()) {
      for (const id of p.sel) {
        const e = byId.get(id);
        if (e && e.type !== "arrow")
          el(
            "rect",
            {
              x: e.x - 6,
              y: e.y - 6,
              width: e.w + 12,
              height: e.h + 12,
              rx: 16,
              fill: "none",
              stroke: p.color,
              "stroke-width": 1.5 * hair,
            },
            overlay,
          );
      }
      if (!p.at) continue;
      const c = el(
        "g",
        { transform: `translate(${p.at.x} ${p.at.y}) scale(${hair})` },
        overlay,
      );
      el(
        "path",
        {
          d: "M0 0L0 16L4.5 12L8 19L10.5 18L7 11L13 11Z",
          fill: p.color,
          stroke: "#fff",
          "stroke-width": 1.2,
        },
        c,
      );
      const w = p.name.length * 6.6 + 16;
      el(
        "rect",
        { x: 12, y: 18, width: w, height: 20, rx: 10, fill: p.color },
        c,
      );
      const t = el(
        "text",
        {
          x: 20,
          y: 32,
          fill: "#fff",
          "font-size": 11,
          "font-weight": 600,
          "font-family": "inherit",
        },
        c,
      );
      t.textContent = p.name;
    }
    if (drag?.k === "marquee") {
      const x = Math.min(drag.from.x, drag.to.x),
        y = Math.min(drag.from.y, drag.to.y);
      el(
        "rect",
        {
          x,
          y,
          width: Math.abs(drag.to.x - drag.from.x),
          height: Math.abs(drag.to.y - drag.from.y),
          fill: SEL,
          "fill-opacity": 0.08,
          stroke: SEL,
          "stroke-width": hair,
        },
        overlay,
      );
    }
    if (drag?.k === "arrow") {
      const a = byId.get(drag.from);
      if (a) arrowPath(overlay, edgePoint(a, drag.to), drag.to, SEL);
    }
    emit();
  }

  const sync = () => {
    elements = canvasElements(map.values());
    byId = new Map(elements.map((e) => [e.id, e]));
    for (const id of selected) if (!byId.has(id)) selected.delete(id);
    if (!fitted && elements.length && svg.clientWidth) {
      fitted = true;
      fit();
    }
    render();
  };
  map.observe(sync);
  const awarenessChanged = () => render();
  awareness?.on("change", awarenessChanged);
  const publish = (at: Point | null) =>
    awareness?.setLocalStateField("canvas", {
      ...(at ?? {}),
      sel: [...selected],
    });
  if (awareness) {
    awareness.setLocalStateField("user", {
      name: safeName(options.name),
      color: safeColor(options.color),
    });
    publish(null);
  }

  function fit() {
    const list = boxes();
    const W = svg.clientWidth || host.clientWidth,
      H = svg.clientHeight || host.clientHeight;
    if (!list.length || !W || !H) {
      view = { x: -40, y: -40, z: 1 };
      render();
      return;
    }
    const b = bbox(list),
      pad = 24;
    const z = Math.min(
      1.25,
      Math.max(MIN_ZOOM, Math.min((W - 2 * pad) / b.w, (H - 2 * pad) / b.h)),
    );
    view = { z, x: b.x - (W / z - b.w) / 2, y: b.y - (H / z - b.h) / 2 };
    render();
  }

  function zoomAt(factor: number, at: Point) {
    const r = svg.getBoundingClientRect();
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.z * factor));
    const sx = at.x - r.left,
      sy = at.y - r.top;
    const wx = sx / view.z + view.x,
      wy = sy / view.z + view.y;
    view = { z, x: wx - sx / z, y: wy - sy / z };
    render();
  }

  function setTool(next: CanvasTool) {
    tool = next;
    svg.classList.toggle("cursor-grab", next === "hand");
    svg.classList.toggle(
      "cursor-crosshair",
      next !== "hand" && next !== "select",
    );
    render();
  }

  function remove(ids: string[]) {
    const gone = deleteIds(elements, ids);
    if (!gone.length) return;
    write(() => gone.forEach((id) => map.delete(id)));
    selected.clear();
    publish(null);
  }

  // Inline text: a textarea in a foreignObject at the element's place (SVG attributes position it, no CSS).
  let editor: {
    fo: SVGForeignObjectElement;
    area: HTMLTextAreaElement;
    id: string;
  } | null = null;
  function editText(id: string) {
    const e = byId.get(id);
    if (!e || e.type === "arrow") return;
    closeEditor(true);
    editing = id;
    const fo = el(
      "foreignObject",
      { x: e.x, y: e.y, width: Math.max(e.w, 120), height: Math.max(e.h, 32) },
      editLayer,
    );
    const area = document.createElement("textarea");
    area.value = e.text ?? "";
    area.maxLength = CANVAS_MAX_TEXT;
    area.setAttribute("aria-label", options.label ?? "Canvas");
    area.className =
      e.type === "text"
        ? "block h-full w-full resize-none border-0 bg-transparent p-0 text-sm font-medium text-foreground outline-none"
        : "block h-full w-full resize-none border-0 bg-transparent px-3 pt-5 text-center text-sm font-medium text-foreground outline-none";
    fo.append(area);
    editor = { fo, area, id };
    render();
    // After the click's own default action (it focuses the board, which would blur and close this editor).
    setTimeout(() => {
      if (editor?.area !== area) return;
      area.focus({ preventScroll: true });
      area.select();
    });
    area.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (
        ev.key === "Escape" ||
        (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey))
      ) {
        ev.preventDefault();
        closeEditor(true);
        svg.focus();
      }
    });
    area.addEventListener("blur", () => closeEditor(true));
  }
  function closeEditor(save: boolean) {
    if (!editor) return;
    const { area, id, fo } = editor;
    editor = null;
    editing = null;
    fo.remove();
    const e = byId.get(id);
    if (e && save) {
      const text = area.value.slice(0, CANVAS_MAX_TEXT);
      if (e.type === "text" && !text.trim()) remove([id]);
      else if (text !== (e.text ?? "")) {
        const fit = defaultSize(e.type, text, e.size ?? 14);
        write(() =>
          put({
            ...e,
            text,
            w: e.type === "text" ? fit.w : Math.max(e.w, fit.w),
            h: e.type === "text" ? fit.h : Math.max(e.h, fit.h),
          }),
        );
      }
    }
    render();
  }

  const hit = (target: EventTarget | null) =>
    (target instanceof Element
      ? target.closest("[data-id]")?.getAttribute("data-id")
      : null) ?? null;

  function down(ev: PointerEvent) {
    svg.focus({ preventScroll: true });
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    svg.setPointerCapture(ev.pointerId);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()] as [Point, Point];
      pinch = {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        view: { ...view },
      };
      // A second finger cancels what the first one began (a new box stays: it is undone with ⌘Z).
      drag = null;
      return;
    }
    if (editor && ev.target instanceof Node && editor.fo.contains(ev.target))
      return;
    closeEditor(true);
    const p = toWorld(ev.clientX, ev.clientY);
    const id = hit(ev.target);
    if (tool === "hand" || ev.button === 1) {
      drag = { k: "pan", sx: ev.clientX, sy: ev.clientY, view: { ...view } };
      return;
    }
    if (tool === "select") {
      if (id) {
        if (ev.shiftKey) {
          if (selected.has(id)) selected.delete(id);
          else selected.add(id);
        } else if (!selected.has(id)) selected = new Set([id]);
        undo.stopCapturing();
        drag = {
          k: "move",
          from: p,
          moved: false,
          orig: new Map(
            [...selected].flatMap((s) => {
              const e = byId.get(s);
              return e && e.type !== "arrow"
                ? [[s, { x: e.x, y: e.y }] as const]
                : [];
            }),
          ),
        };
      } else {
        if (!ev.shiftKey) selected.clear();
        drag = { k: "marquee", from: p, to: p, base: new Set(selected) };
      }
      publish(p);
      render();
      return;
    }
    if (tool === "arrow") {
      if (id && byId.get(id)?.type !== "arrow")
        drag = { k: "arrow", from: id, to: p };
      return;
    }
    if (elements.length >= CANVAS_MAX_ELEMENTS) return;
    if (tool === "text") {
      const e: CanvasElement = {
        id: newId(),
        type: "text",
        x: snap(p.x),
        y: snap(p.y - 10),
        w: 200,
        h: 32,
        text: "",
        z: topZ() + 1,
        by: options.by,
        at: Date.now(),
      };
      undo.stopCapturing();
      write(() => put(e));
      sync();
      selected = new Set([e.id]);
      setTool("select");
      editText(e.id);
      return;
    }
    const e: CanvasElement = {
      id: newId(),
      type: tool,
      x: snap(p.x),
      y: snap(p.y),
      w: 8,
      h: 8,
      z: topZ() + 1,
      by: options.by,
      at: Date.now(),
    };
    undo.stopCapturing();
    write(() => put(e));
    drag = { k: "new", from: { x: snap(p.x), y: snap(p.y) }, id: e.id };
  }

  function move(ev: PointerEvent) {
    const p = toWorld(ev.clientX, ev.clientY);
    if (pointers.has(ev.pointerId))
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()] as [Point, Point];
      const dist = Math.hypot(a.x - b.x, a.y - b.y),
        mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const z = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, pinch.view.z * (dist / (pinch.dist || 1))),
      );
      const r = svg.getBoundingClientRect();
      const wx = (pinch.mid.x - r.left) / pinch.view.z + pinch.view.x,
        wy = (pinch.mid.y - r.top) / pinch.view.z + pinch.view.y;
      view = { z, x: wx - (mid.x - r.left) / z, y: wy - (mid.y - r.top) / z };
      render();
      return;
    }
    if (ev.pointerType === "mouse" || drag) publish(p);
    if (!drag) {
      if (awareness) render();
      return;
    }
    if (drag.k === "pan") {
      view = {
        ...drag.view,
        x: drag.view.x - (ev.clientX - drag.sx) / view.z,
        y: drag.view.y - (ev.clientY - drag.sy) / view.z,
      };
    } else if (drag.k === "move") {
      const dx = snap(p.x - drag.from.x),
        dy = snap(p.y - drag.from.y);
      if (!dx && !dy && !drag.moved) return;
      drag.moved = true;
      const orig = drag.orig;
      write(() => {
        for (const [id, o] of orig) {
          const e = byId.get(id);
          if (e) put({ ...e, x: o.x + dx, y: o.y + dy });
        }
      });
    } else if (drag.k === "marquee") {
      drag.to = p;
      const x0 = Math.min(drag.from.x, p.x),
        x1 = Math.max(drag.from.x, p.x),
        y0 = Math.min(drag.from.y, p.y),
        y1 = Math.max(drag.from.y, p.y);
      selected = new Set(drag.base);
      for (const e of boxes())
        if (e.x >= x0 && e.y >= y0 && e.x + e.w <= x1 && e.y + e.h <= y1)
          selected.add(e.id);
      // An arrow is in when both its ends are.
      for (const e of elements)
        if (e.type === "arrow" && selected.has(e.from!) && selected.has(e.to!))
          selected.add(e.id);
    } else if (drag.k === "new") {
      const e = byId.get(drag.id);
      if (e) {
        const from = drag.from;
        const x = snap(Math.min(p.x, from.x)),
          y = snap(Math.min(p.y, from.y)),
          w = Math.max(8, snap(Math.abs(p.x - from.x))),
          h = Math.max(8, snap(Math.abs(p.y - from.y)));
        write(() => put({ ...e, x, y, w, h }));
      }
    } else if (drag.k === "arrow") drag.to = p;
    render();
  }

  function up(ev: PointerEvent) {
    pointers.delete(ev.pointerId);
    if (pinch) {
      if (pointers.size < 2) pinch = null;
      return;
    }
    const d = drag;
    drag = null;
    if (!d) return;
    if (d.k === "new") {
      const e = byId.get(d.id);
      // A click with no drag: the default size, centered on the click.
      if (e && e.w <= 16 && e.h <= 16) {
        const s = defaultSize(e.type);
        write(() =>
          put({
            ...e,
            x: snap(d.from.x - s.w / 2),
            y: snap(d.from.y - s.h / 2),
            w: s.w,
            h: s.h,
          }),
        );
      }
      undo.stopCapturing();
      selected = new Set([d.id]);
      setTool("select");
      publish(null);
    } else if (d.k === "arrow") {
      const target = document.elementFromPoint(ev.clientX, ev.clientY);
      const to = hit(target);
      if (
        to &&
        to !== d.from &&
        byId.get(to)?.type !== "arrow" &&
        elements.length < CANVAS_MAX_ELEMENTS
      ) {
        const e: CanvasElement = {
          id: newId(),
          type: "arrow",
          x: 0,
          y: 0,
          w: 0,
          h: 0,
          from: d.from,
          to,
          z: topZ() + 1,
          by: options.by,
          at: Date.now(),
        };
        undo.stopCapturing();
        write(() => put(e));
        undo.stopCapturing();
      }
    } else if (d.k === "move") undo.stopCapturing();
    else if (d.k === "marquee") publish(null);
    render();
  }

  function dbl(ev: MouseEvent) {
    const id = hit(ev.target);
    if (id && byId.get(id)?.type !== "arrow") {
      selected = new Set([id]);
      editText(id);
    } else if (
      !id &&
      tool === "select" &&
      elements.length < CANVAS_MAX_ELEMENTS
    ) {
      const p = toWorld(ev.clientX, ev.clientY);
      const e: CanvasElement = {
        id: newId(),
        type: "text",
        x: snap(p.x),
        y: snap(p.y - 10),
        w: 200,
        h: 32,
        text: "",
        z: topZ() + 1,
        by: options.by,
        at: Date.now(),
      };
      write(() => put(e));
      sync();
      selected = new Set([e.id]);
      editText(e.id);
    }
  }

  function wheel(ev: WheelEvent) {
    ev.preventDefault();
    if (ev.ctrlKey || ev.metaKey)
      zoomAt(Math.exp(-ev.deltaY * 0.01), { x: ev.clientX, y: ev.clientY });
    else {
      view = {
        ...view,
        x: view.x + ev.deltaX / view.z,
        y: view.y + ev.deltaY / view.z,
      };
      render();
    }
  }

  const KEYS: Record<string, CanvasTool> = {
    v: "select",
    h: "hand",
    r: "rect",
    o: "ellipse",
    a: "arrow",
    t: "text",
  };
  function key(ev: KeyboardEvent) {
    if (editor) return;
    const mod = ev.metaKey || ev.ctrlKey;
    if (mod && ev.key.toLowerCase() === "z") {
      ev.preventDefault();
      if (ev.shiftKey) undo.redo();
      else undo.undo();
      return;
    }
    if (mod && ev.key.toLowerCase() === "a") {
      ev.preventDefault();
      selected = new Set(elements.map((e) => e.id));
      render();
      return;
    }
    if (ev.key === "Backspace" || ev.key === "Delete") {
      ev.preventDefault();
      remove([...selected]);
      return;
    }
    if (ev.key === "Escape") {
      selected.clear();
      setTool("select");
      publish(null);
      return;
    }
    if (ev.key === "Enter" && selected.size === 1) {
      ev.preventDefault();
      editText([...selected][0]!);
      return;
    }
    const t = !mod && !ev.altKey ? KEYS[ev.key.toLowerCase()] : undefined;
    if (t) setTool(t);
  }
  const leave = () => publish(null);
  const resized = new ResizeObserver(() => {
    if (!fitted && elements.length && svg.clientWidth) {
      fitted = true;
      fit();
    } else render();
  });
  resized.observe(host);
  const stackChanged = () => emit();
  undo.on("stack-item-added", stackChanged);
  undo.on("stack-item-popped", stackChanged);

  svg.addEventListener("pointerdown", down);
  svg.addEventListener("pointermove", move);
  svg.addEventListener("pointerup", up);
  svg.addEventListener("pointercancel", up);
  svg.addEventListener("pointerleave", leave);
  svg.addEventListener("dblclick", dbl);
  svg.addEventListener("wheel", wheel, { passive: false });
  svg.addEventListener("keydown", key);

  sync();
  return {
    setTool,
    zoomBy: (factor) => {
      const r = svg.getBoundingClientRect();
      zoomAt(factor, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
    },
    fit,
    undo: () => undo.undo(),
    redo: () => undo.redo(),
    deleteSelection: () => remove([...selected]),
    state: () => ({
      tool,
      zoom: view.z,
      selected: selected.size,
      count: elements.length,
      canUndo: undo.undoStack.length > 0,
      canRedo: undo.redoStack.length > 0,
    }),
    destroy() {
      cancelAnimationFrame(frame);
      resized.disconnect();
      map.unobserve(sync);
      awareness?.off("change", awarenessChanged);
      awareness?.setLocalStateField("canvas", null);
      undo.destroy();
      svg.remove();
    },
  };
}

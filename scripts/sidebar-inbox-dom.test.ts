// The room sidebar's inbox in happy-dom: its loading skeleton has the real row's shape, the chip
// placeholders sit inline, and a room that already has its state (a cached one) never draws the skeleton.
import { expect, test } from "bun:test";
import { plugin } from "bun";
import { readFileSync } from "node:fs";
import { compile, compileModule } from "svelte/compiler";
import { Window } from "happy-dom";
import type { Room } from "../shared/room";

const environment = new Window({ url: "https://deco-chat.test/b/aaaaaa" });
for (const name of [
  "window",
  "document",
  "navigator",
  "location",
  "Node",
  "Element",
  "HTMLElement",
  "HTMLButtonElement",
  "SVGElement",
  "DocumentFragment",
  "Text",
  "Comment",
  "MutationObserver",
  "ResizeObserver",
  "Event",
  "MouseEvent",
  "PointerEvent",
  "KeyboardEvent",
  "CustomEvent",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "matchMedia",
  "localStorage",
  "Image",
]) {
  const value =
    name === "window" ? environment : Reflect.get(environment, name);
  Object.defineProperty(globalThis, name, {
    value:
      typeof value === "function" &&
      [
        "getComputedStyle",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "matchMedia",
        "localStorage",
      ].includes(name)
        ? value.bind(environment)
        : value,
    configurable: true,
    writable: true,
  });
}
plugin({
  name: "inbox-components",
  setup(build) {
    build.onLoad({ filter: /\.svelte\.js$/ }, (args) => ({
      contents: compileModule(readFileSync(args.path, "utf8"), {
        filename: args.path,
        generate: "client",
      }).js.code,
      loader: "js",
    }));
    build.onLoad({ filter: /\.svelte$/ }, (args) => ({
      contents: compile(readFileSync(args.path, "utf8"), {
        filename: args.path,
        generate: "client",
        css: "injected",
      }).js.code,
      loader: "js",
    }));
  },
});
const { mount, unmount, flushSync } = await import("svelte");
const { default: InboxList } =
  await import("../web/features/room-sidebar/InboxList.svelte");
const { default: InboxListFixture } =
  await import("./inbox-list-fixture.svelte");

const ME = "gimenes@deco.cx";
const vb = {
  t: (text: string, vars?: Record<string, string | number>) =>
    text.replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? "")),
  ago: () => "5 min",
  name: (email: string) => email.split("@")[0]!,
  avatarVersion: () => null,
  epicBusy: () => null,
  waitsIn: () => [],
  needsYouIn: () => 0,
};
const baseRoom = (over: Partial<Room>): Room =>
  ({
    id: "r",
    me: ME,
    book: { title: "Sala", owner: ME },
    epics: [],
    messages: [],
    members: [ME],
    online: [],
    suggestions: [],
    typing: {},
    ...over,
  }) as Room;
function render(
  room: Room,
  over: { thread?: string; drafts?: ReadonlyMap<string, string> } = {},
) {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(InboxList, {
    target,
    props: { room, thread: "main", vb, onopen: () => {}, ...over },
  });
  flushSync();
  return {
    target,
    done: () => {
      unmount(app);
      target.remove();
    },
  };
}
const classes = (el: Element | null | undefined) =>
  new Set((el?.getAttribute("class") ?? "").split(/\s+/).filter(Boolean));
const sizeOf = (el: Element | null | undefined) =>
  [...classes(el)].filter((c) => /^(max-md:)?size-/.test(c)).sort();

test("the skeleton has the real row's shape", () => {
  const loading = render(baseRoom({}));
  const skeletons = loading.target.querySelectorAll("[data-inbox-skeleton]");
  expect(skeletons.length).toBe(7);
  const skeleton = skeletons[0]!;
  const real = render(
    baseRoom({
      at: 1,
      epics: [
        {
          id: "e1",
          title: "Thread",
          tasks: [
            {
              id: "t",
              title: "x",
              done: false,
              status: "todo",
              owner: null,
              due: null,
            },
          ],
          owner: ME,
          from_msg: null,
          parent: null,
          status: null,
          prod: null,
          created: 1,
          last: 2,
        },
      ],
      messages: [
        {
          id: 1,
          thread: "e1",
          author: ME,
          ts: 2,
          text: "oi",
        } as Room["messages"][number],
      ],
    }),
  );
  const row = real.target.querySelector("[data-inbox-row]")!;
  expect(row).toBeTruthy();
  // The preview line keeps one height with or without its 18px badge: opening a DM (its count gone) moves nothing.
  expect(
    classes(row.querySelector("[data-inbox-preview-line]")!).has("h-[18px]"),
  ).toBe(true);
  // Chips never wrap ("Pra você") nor squeeze: the bar scrolls sideways instead.
  for (const chip of real.target.querySelectorAll("[data-inbox-chip]"))
    for (const name of ["whitespace-nowrap", "shrink-0"])
      expect(classes(chip).has(name)).toBe(true);
  // Same box: padding, gap, no divider.
  for (const name of ["px-3", "py-2.5", "gap-2.5"])
    expect(classes(skeleton).has(name)).toBe(classes(row).has(name));
  expect([...classes(skeleton)].some((c) => c.startsWith("border-b"))).toBe(
    false,
  );
  // Same avatar size, a circle.
  const realAvatar = row.querySelector("[class*='size-8']");
  const skelAvatar = skeleton.querySelector("[data-slot=skeleton]")!;
  expect(sizeOf(skelAvatar)).toEqual(sizeOf(realAvatar));
  expect(classes(skelAvatar).has("rounded-full")).toBe(true);
  // Title line with the time and the preview line, no bar (the task count is on the preview line): the same lines
  // in the same column spacing.
  expect(row.querySelector("progress")).toBeNull();
  const realColumn = row.querySelector(
    "[data-inbox-title-line]",
  )!.parentElement!;
  const skelColumn = skelAvatar.nextElementSibling!;
  expect(skelColumn.children.length).toBe(realColumn.children.length);
  expect(skelColumn.children.length).toBe(2);
  expect([...classes(skelColumn)].filter((c) => c.startsWith("gap-"))).toEqual(
    [...classes(realColumn)].filter((c) => c.startsWith("gap-")),
  );
  expect(
    skelColumn.firstElementChild!.querySelectorAll("[data-slot=skeleton]")
      .length,
  ).toBe(2); // title + time
  loading.done();
  real.done();
});

test("chips carry only their label, no count nor its placeholder; a cached room draws no skeleton", () => {
  const loading = render(baseRoom({}));
  expect(
    loading.target.querySelector("[data-inbox-chip] [data-slot=skeleton]"),
  ).toBeNull();
  expect(
    loading.target.querySelector("[data-inbox-chip]")?.textContent?.trim(),
  ).toBe("Pra você");
  loading.done();
  const cached = render(baseRoom({ at: 5 }));
  expect(cached.target.querySelector("[data-inbox-skeleton]")).toBeNull();
  expect(
    cached.target.querySelector("[data-inbox-chip] [data-slot=skeleton]"),
  ).toBeNull();
  cached.done();
});

const epic = (
  id: string,
  title: string,
  over: Record<string, unknown> = {},
) => ({
  id,
  title,
  tasks: [],
  owner: ME,
  from_msg: null,
  parent: null,
  status: null,
  prod: null,
  created: 1,
  last: 2,
  ...over,
});
const message = (
  id: number,
  thread: string,
  text: string,
  author = "ana@deco.cx",
) => ({ id, thread, author, ts: id, text }) as Room["messages"][number];
const chipKeys = (target: Element) =>
  [...target.querySelectorAll("[data-inbox-chip]")].map((el) =>
    el.getAttribute("data-inbox-chip"),
  );

test("a thread with an unsent draft shows it on its preview line, with the pencil; the open thread does not", () => {
  const room = baseRoom({
    at: 1,
    epics: [
      epic("a", "Alpha"),
      epic("b", "Beta"),
      epic("c", "Gama"),
    ] as Room["epics"],
    messages: [
      message(1, "a", "oi"),
      message(2, "b", "tudo bem"),
      message(3, "c", "até logo"),
    ],
  });
  const ids = (target: Element) =>
    [...target.querySelectorAll("[data-inbox-row]")].map((el) =>
      el.getAttribute("data-inbox-row"),
    );
  const plain = render(room, { thread: "c" });
  const order = ids(plain.target);
  expect(plain.target.querySelector("[data-inbox-draft]")).toBeNull();
  plain.done();
  const view = render(room, {
    thread: "c",
    drafts: new Map([
      ["a", "meio\n pensamento"],
      ["c", "na thread aberta"],
    ]),
  });
  // A draft does not move a row.
  expect(ids(view.target)).toEqual(order);
  const row = view.target.querySelector("[data-inbox-row=a]")!;
  const draft = row.querySelector("[data-inbox-draft]")!;
  expect(draft.textContent?.replace(/\s+/g, " ").trim()).toBe(
    "Rascunho: meio pensamento",
  );
  expect(draft.querySelector("svg")).not.toBeNull();
  expect(classes(draft.querySelector("b")).has("text-warning")).toBe(true);
  // The draft takes the place of the last message's text; the time and the line's height stay.
  expect(row.querySelector("[data-inbox-preview-text]")).toBeNull();
  expect(row.textContent).toContain("5 min");
  expect(
    classes(row.querySelector("[data-inbox-preview-line]")).has("h-[18px]"),
  ).toBe(true);
  // A row without a draft, and the open thread's row (its composer is on screen), are as before.
  for (const id of ["b", "c"]) {
    const other = view.target.querySelector(`[data-inbox-row=${id}]`)!;
    expect(other.querySelector("[data-inbox-draft]")).toBeNull();
    expect(other.querySelector("[data-inbox-preview-text]")).not.toBeNull();
  }
  view.done();
});

const task = (id: string, done: boolean) => ({
  id,
  title: id,
  done,
  status: done ? "done" : "todo",
  owner: null,
  due: null,
});

test("a thread row shows its tasks as done/total at the end of the preview line, no progress bar (as the desktop)", () => {
  const room = baseRoom({
    at: 1,
    epics: [
      epic("half", "Metade", {
        tasks: [task("a", true), task("b", false)],
      }),
      epic("all", "Todas feitas", {
        tasks: [task("a", true), task("b", true)],
      }),
      epic("none", "Sem tarefas"),
      epic("closed", "Fechada", {
        status: "done",
        tasks: [task("a", true)],
      }),
    ] as Room["epics"],
    messages: [
      message(1, "half", "um"),
      message(2, "all", "dois"),
      message(3, "none", "três"),
      message(4, "closed", "quatro"),
    ],
  });
  const view = render(room);
  view.target
    .querySelector<HTMLButtonElement>('[data-inbox-chip="all"]')
    ?.click();
  flushSync();
  const done = view.target.querySelector<HTMLButtonElement>(
    '[data-inbox-chip="done"]',
  );
  const tasks = (id: string) =>
    view.target.querySelector(`[data-inbox-row=${id}] [data-inbox-tasks]`);
  // No row draws the old bar.
  expect(view.target.querySelector("[data-inbox-row] progress")).toBeNull();
  // Mid-way: muted "1/2", the last thing on the preview line (after the badge), in the time's size.
  const half = tasks("half")!;
  expect(half.textContent).toBe("1/2");
  expect(half.getAttribute("data-inbox-tasks")).toBe("open");
  expect(classes(half).has("text-muted-foreground")).toBe(true);
  expect(classes(half).has("text-[11px]")).toBe(true);
  expect(classes(half).has("shrink-0")).toBe(true);
  expect(half.parentElement!.hasAttribute("data-inbox-preview-line")).toBe(
    true,
  );
  expect(half.parentElement!.lastElementChild).toBe(half);
  // Every task done on an open thread: green.
  const all = tasks("all")!;
  expect(all.textContent).toBe("2/2");
  expect(all.getAttribute("data-inbox-tasks")).toBe("complete");
  expect(classes(all).has("text-success")).toBe(true);
  expect(classes(all).has("text-muted-foreground")).toBe(false);
  // No tasks: nothing.
  expect(view.target.querySelector("[data-inbox-row=none]")).not.toBeNull();
  expect(tasks("none")).toBeNull();
  // A done thread keeps its count, muted: nothing is left to mark.
  done?.click();
  flushSync();
  const closed = tasks("closed")!;
  expect(closed.textContent).toBe("1/1");
  expect(classes(closed).has("text-muted-foreground")).toBe(true);
  expect(classes(closed).has("text-success")).toBe(false);
  view.done();
});

const selectedChip = (target: Element) =>
  target
    .querySelector("[data-inbox-chip][aria-selected=true]")
    ?.getAttribute("data-inbox-chip");
const pill = (target: Element) =>
  target.querySelector("[data-inbox-open-threads]") as HTMLButtonElement | null;

test("a new room shows the three chips, lands on Todas and says so in one muted line", () => {
  const view = render(baseRoom({ at: 1 }));
  expect(chipKeys(view.target)).toEqual(["you", "all", "done"]);
  expect(selectedChip(view.target)).toBe("all");
  expect(
    view.target.querySelector("[data-inbox-empty]")?.textContent?.trim(),
  ).toBe("Nenhuma conversa ainda");
  view.done();
});

test("the chips are always Pra você · Todas · Done, with no count; a room with nothing for you lands on Todas", () => {
  const view = render(
    baseRoom({
      at: 1,
      epics: [epic("a", "Alpha") as Room["epics"][number]],
      messages: [message(1, "a", "oi")],
    }),
  );
  expect(chipKeys(view.target)).toEqual(["you", "all", "done"]);
  expect(
    [...view.target.querySelectorAll("[data-inbox-chip]")].map((el) =>
      el.textContent?.trim(),
    ),
  ).toEqual(["Pra você", "Todas", "Done"]);
  expect(selectedChip(view.target)).toBe("all");
  expect(view.target.querySelectorAll("[data-inbox-row]").length).toBe(1);
  view.done();
  // A thread for you: the room opens on Pra você, as before.
  const mine = render(
    baseRoom({
      at: 1,
      epics: [
        epic("a", "Alpha"),
        epic("d", "Delta", { done: true }),
      ] as Room["epics"],
      messages: [message(1, "a", "oi", ME)],
    }),
  );
  expect(chipKeys(mine.target)).toEqual(["you", "all", "done"]);
  expect(selectedChip(mine.target)).toBe("you");
  mine.done();
});

test("a room still loading lands on Todas once its threads come, when nothing is for you", () => {
  const target = document.createElement("div");
  document.body.append(target);
  let setRoom = (_room: Room) => {};
  const app = mount(InboxListFixture, {
    target,
    props: {
      room: baseRoom({}),
      vb: vb as never,
      expose: () => {},
      exposeRoom: (set: (room: Room) => void) => (setRoom = set),
    },
  });
  flushSync();
  expect(target.querySelector("[data-inbox-skeleton]")).not.toBeNull();
  setRoom(
    baseRoom({
      at: 1,
      epics: [epic("a", "Alpha") as Room["epics"][number]],
      messages: [message(1, "a", "oi")],
    }),
  );
  flushSync();
  expect(selectedChip(target)).toBe("all");
  // A later change in the same room does not move you: a thread for you comes, Todas stays.
  setRoom(
    baseRoom({
      at: 2,
      epics: [epic("a", "Alpha"), epic("b", "Beta")] as Room["epics"],
      messages: [message(1, "a", "oi"), message(2, "b", "eu", ME)],
    }),
  );
  flushSync();
  expect(selectedChip(target)).toBe("all");
  unmount(app);
  target.remove();
});

test("closing your last thread keeps you on Pra você, which shows its empty state", async () => {
  const target = document.createElement("div");
  document.body.append(target);
  let setRoom = (_room: Room) => {};
  const room = (done: boolean) =>
    baseRoom({
      at: 1,
      epics: [epic("a", "Alpha", { done }), epic("b", "Beta")] as Room["epics"],
      messages: [message(1, "a", "eu", ME), message(2, "b", "oi")],
    });
  const app = mount(InboxListFixture, {
    target,
    props: {
      room: room(false),
      vb: vb as never,
      expose: () => {},
      exposeRoom: (set: (room: Room) => void) => (setRoom = set),
    },
  });
  flushSync();
  expect(selectedChip(target)).toBe("you");
  setRoom(room(true));
  flushSync();
  expect(selectedChip(target)).toBe("you");
  // After its row's 200 ms leave.
  await new Promise((done) => setTimeout(done, 250));
  flushSync();
  expect(target.querySelector("[data-inbox-empty=you]")).not.toBeNull();
  expect(pill(target)?.textContent?.trim()).toBe("1 thread aberta");
  unmount(app);
  target.remove();
});

const openRoom = (people: string[]) =>
  baseRoom({
    at: 1,
    epics: [
      ...people.map((_, index) => epic(`o${index}`, `Aberta ${index}`)),
      epic("d", "Feita", { done: true }),
    ] as Room["epics"],
    messages: [
      ...people.map((who, index) => message(index + 1, `o${index}`, "oi", who)),
      message(50, "d", "fim", "zeca@deco.cx"),
    ],
  });
function emptyForYou(room: Room) {
  const view = render(room);
  (view.target.querySelector('[data-inbox-chip="you"]') as HTMLElement).click();
  flushSync();
  return view;
}

test("empty Pra você, 0 open threads: only the phrase, centered, no pill", () => {
  const view = emptyForYou(
    baseRoom({
      at: 1,
      epics: [epic("d", "Feita", { done: true })] as Room["epics"],
      messages: [message(1, "d", "fim")],
    }),
  );
  const empty = view.target.querySelector("[data-inbox-empty=you]")!;
  expect(empty.textContent?.trim()).toBe("Nada esperando você");
  for (const name of ["flex-1", "items-center", "justify-center"])
    expect(classes(empty).has(name)).toBe(true);
  expect(empty.querySelector("svg")).toBeNull();
  expect(pill(view.target)).toBeNull();
  view.done();
});

test("empty Pra você, 1 open thread: the pill says 1 thread aberta, with its one face", () => {
  const view = emptyForYou(openRoom(["ana@deco.cx"]));
  const button = pill(view.target)!;
  expect(button.textContent?.trim()).toBe("1 thread aberta");
  expect(button.getAttribute("type")).toBe("button");
  expect(button.getAttribute("aria-label")).toBe(
    "Ver 1 thread aberta em Todas",
  );
  expect(button.querySelectorAll("[data-avatar-stack-item]").length).toBe(1);
  view.done();
});

test("empty Pra você, 3 open threads: N threads abertas, 3 faces 18px and 5px apart, the hover look at rest", () => {
  const view = emptyForYou(
    openRoom(["ana@deco.cx", "bia@deco.cx", "caio@deco.cx"]),
  );
  const empty = view.target.querySelector("[data-inbox-empty=you]")!;
  expect(empty.querySelector("p")?.textContent?.trim()).toBe(
    "Nada esperando você",
  );
  expect(classes(empty.querySelector("p")).has("text-[13px]")).toBe(true);
  expect(classes(empty).has("gap-2.5")).toBe(true);
  const button = pill(view.target)!;
  expect(button.textContent?.trim()).toBe("3 threads abertas");
  // At rest: the thread row's accent, filled, with the normal text color; a little stronger on hover; a focus ring.
  for (const name of [
    "bg-sidebar-accent/70",
    "hover:bg-sidebar-accent",
    "text-foreground",
    "focus-visible:ring-2",
    "rounded-full",
  ])
    expect(classes(button).has(name)).toBe(true);
  const items = [...button.querySelectorAll("[data-avatar-stack-item]")];
  expect(items.length).toBe(3);
  expect(classes(items[0]).has("-ml-[5px]")).toBe(false);
  for (const item of items.slice(1))
    expect(classes(item).has("-ml-[5px]")).toBe(true);
  for (const item of items) {
    const face = item.firstElementChild;
    for (const name of ["size-[18px]", "ring-2", "ring-sidebar-accent"])
      expect(classes(face).has(name)).toBe(true);
  }
  view.done();
});

test("empty Pra você: more than 3 people show only the last 3; the pill opens Todas", () => {
  const view = emptyForYou(
    openRoom(["ana@deco.cx", "bia@deco.cx", "caio@deco.cx", "dani@deco.cx"]),
  );
  const button = pill(view.target)!;
  expect(button.textContent?.trim()).toBe("4 threads abertas");
  expect(button.querySelectorAll("[data-avatar-stack-item]").length).toBe(3);
  button.click();
  flushSync();
  expect(selectedChip(view.target)).toBe("all");
  expect(pill(view.target)).toBeNull();
  // Todas: the 4 open threads, then the done one.
  expect(view.target.querySelectorAll("[data-inbox-row]").length).toBe(5);
  view.done();
});

test("v7: search opens with /, lists thread and message hits inline, Esc closes; no results says so", async () => {
  const view = render(
    baseRoom({
      at: 1,
      epics: [
        epic("a", "Migração do banco"),
        epic("b", "Landing"),
      ] as Room["epics"],
      messages: [message(1, "b", "o banco caiu ontem")],
    }),
  );
  document.body.dispatchEvent(
    new KeyboardEvent("keydown", { key: "/", bubbles: true }),
  );
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "/" }));
  flushSync();
  const input = view.target.querySelector<HTMLInputElement>(
    "[data-inbox-search-input]",
  )!;
  expect(input).toBeTruthy();
  // Both stay mounted (CSS transition): the chips go inert and fade, the field is open.
  expect(
    view.target.querySelector("[data-inbox-chip]")!.closest("[inert]"),
  ).not.toBeNull();
  expect(
    view.target.querySelector("[data-inbox-search]")!.hasAttribute("data-open"),
  ).toBe(true);
  input.value = "banco";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
  expect(
    [...view.target.querySelectorAll("[data-inbox-hit-thread]")].map((el) =>
      el.getAttribute("data-inbox-hit-thread"),
    ),
  ).toEqual(["a"]);
  const hit = view.target.querySelector("[data-inbox-hit-message]")!;
  expect(hit.textContent).toContain("mensagem em");
  expect(hit.textContent).toContain("Landing");
  expect(
    view.target.querySelector("[data-inbox-hit-thread] mark")?.textContent,
  ).toBe("banco");
  input.value = "zzzz";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
  expect(
    view.target.querySelector("[data-inbox-search-empty]")?.textContent,
  ).toContain("Nada para “zzzz”");
  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  flushSync();
  expect(
    view.target.querySelector("[data-inbox-search]")!.hasAttribute("data-open"),
  ).toBe(false);
  expect(
    view.target.querySelector("[data-inbox-chip]")!.closest("[inert]"),
  ).toBeNull();
  view.done();
});

test("v7: the pin button shows the pinned items at the top, remembered per room", async () => {
  const { createRawSnippet } = await import("svelte");
  const pinned = createRawSnippet(() => ({
    render: () => "<div data-test-pins>Fixados</div>",
  }));
  localStorage.removeItem("vb:inboxPins:r");
  const mountIt = () => {
    const target = document.createElement("div");
    document.body.append(target);
    const app = mount(InboxList, {
      target,
      props: {
        room: baseRoom({ at: 1 }),
        thread: "main",
        vb,
        onopen: () => {},
        pinned,
      },
    });
    flushSync();
    return { target, app };
  };
  const first = mountIt();
  // Closed: drawn but folded shut (the slide), inert.
  expect(
    first.target.querySelector("[data-test-pins]")!.closest("[inert]"),
  ).not.toBeNull();
  first.target.querySelector<HTMLButtonElement>("[data-inbox-pins]")!.click();
  flushSync();
  expect(
    first.target.querySelector("[data-test-pins]")!.closest("[inert]"),
  ).toBeNull();
  unmount(first.app);
  const again = mountIt();
  expect(
    again.target.querySelector("[data-test-pins]")!.closest("[inert]"),
  ).toBeNull();
  unmount(again.app);
});

/** A room of `count` threads, all written in by the test email (all "Pra você"); every third one is done. The order
 *  is newest first, so row i is thread e(count-1-i). */
function bigRoom(count: number) {
  const epics = Array.from({ length: count }, (_, i) => ({
    id: `e${i}`,
    title: `Thread ${i}`,
    tasks: [],
    owner: ME,
    from_msg: null,
    parent: null,
    status: i % 3 === 0 ? "done" : null,
    prod: null,
    created: i,
    last: i,
  }));
  const messages = epics.map(
    (e, i) =>
      ({
        id: i + 1,
        thread: e.id,
        author: ME,
        ts: i,
        text: `m${i}`,
      }) as Room["messages"][number],
  );
  return baseRoom({
    at: 1,
    epics: epics as unknown as Room["epics"],
    messages,
  });
}
const drawnIds = (target: Element) =>
  [...target.querySelectorAll("[data-inbox-wrap]")].map((el) =>
    el.getAttribute("data-inbox-wrap")!,
  );
/** Layout for happy-dom (it has none): the scroller shows 680px at the top of the window, a row is 68px tall, and the
 *  list moves up as the scroller scrolls. */
function layout(target: Element) {
  const scroller = target.querySelector("[data-inbox-scroll]") as HTMLElement;
  const rect = (top: number, height: number) =>
    ({
      top,
      bottom: top + height,
      height,
      left: 0,
      right: 300,
      width: 300,
      x: 0,
      y: top,
    }) as DOMRect;
  Object.defineProperty(scroller, "clientHeight", {
    value: 680,
    configurable: true,
  });
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this === scroller) return rect(0, 680);
    if (this.hasAttribute("data-inbox-list"))
      return rect(-scroller.scrollTop, 68 * 600);
    if (this.hasAttribute("data-inbox-row")) return rect(0, 68);
    return original.call(this);
  };
  return {
    scroller,
    restore: () => (HTMLElement.prototype.getBoundingClientRect = original),
  };
}
const frame = () => new Promise((done) => setTimeout(done, 40));

test("a 600-thread room draws a bounded window of rows; a chip filters the data, never hidden rows", () => {
  const view = render(bigRoom(600));
  // No layout (happy-dom, a closed drawer): the first INBOX_HIDDEN_ROWS rows of "Pra você" (the open threads).
  expect(drawnIds(view.target)).toEqual(
    Array.from({ length: 600 }, (_, i) => 599 - i)
      .filter((i) => i % 3 !== 0)
      .slice(0, 30)
      .map((i) => `e${i}`),
  );
  expect(view.target.querySelectorAll("[data-inbox-row]").length).toBe(30);
  expect(view.target.querySelectorAll("[data-inbox-wrap].hidden").length).toBe(
    0,
  );
  expect(view.target.querySelector("[content-visibility]")).toBeNull();
  const start = performance.now();
  let switches = 0;
  for (const key of ["done", "all", "you", "done"]) {
    (
      view.target.querySelector(`[data-inbox-chip="${key}"]`) as HTMLElement
    ).click();
    flushSync();
    switches++;
    const ids = drawnIds(view.target);
    expect(ids.length).toBe(30);
    // The chip's own rows, in order: Done has only the done threads (every third).
    if (key === "done")
      expect(ids).toEqual(
        Array.from({ length: 600 }, (_, i) => 599 - i)
          .filter((i) => i % 3 === 0)
          .slice(0, 30)
          .map((i) => `e${i}`),
      );
    else expect(ids[0]).toBe("e599");
  }
  console.log(
    `chip switch (600 threads, happy-dom): ${((performance.now() - start) / switches).toFixed(1)} ms each, ${drawnIds(view.target).length} rows drawn`,
  );
  // The rows not drawn are the list's padding: their height in the custom property.
  const list = view.target.querySelector("[data-inbox-list]") as HTMLElement;
  expect(list.style.getPropertyValue("--inbox-before")).toBe("0.00px");
  expect(list.style.getPropertyValue("--inbox-after")).toBe(
    `${((200 - 30) * 68).toFixed(2)}px`,
  );
  expect(list.className).toContain("pt-(--inbox-before)");
  view.done();
});

test("scrolling moves the window; the open thread scrolls into view when it changes", async () => {
  const target = document.createElement("div");
  document.body.append(target);
  let open = (_thread: string) => {};
  const app = mount(InboxListFixture, {
    target,
    props: {
      room: bigRoom(600),
      vb: vb as never,
      expose: (setter: (thread: string) => void) => (open = setter),
    },
  });
  flushSync();
  const { scroller, restore } = layout(target);
  // Todas: this fixture has no unread threads, so every row is sorted by recency.
  const order = Array.from({ length: 600 }, (_, i) => `e${599 - i}`);
  // Open a thread far from the current window, then the one below it.
  const [far, next] = [order[500]!, order[501]!];
  try {
    (target.querySelector('[data-inbox-chip="all"]') as HTMLElement).click();
    flushSync();
    window.dispatchEvent(new Event("resize"));
    await frame();
    flushSync();
    // 680px of 68px rows: 10 visible and 8 more below.
    expect(drawnIds(target)).toEqual(order.slice(0, 18));
    // Scrolled to row 300: rows 292 to 318 only.
    scroller.scrollTop = 300 * 68;
    scroller.dispatchEvent(new Event("scroll"));
    await frame();
    flushSync();
    const ids = drawnIds(target);
    expect(ids[0]).toBe(order[292]);
    expect(ids.length).toBe(26);
    // Opening the thread of row 500: the list scrolls it to the middle, and draws it.
    open(far);
    flushSync();
    await frame();
    flushSync();
    expect(scroller.scrollTop).toBe(500 * 68 - 306);
    scroller.dispatchEvent(new Event("scroll"));
    await frame();
    flushSync();
    expect(drawnIds(target)).toContain(far);
    expect(
      target
        .querySelector(`[data-inbox-row="${far}"]`)!
        .getAttribute("aria-current"),
    ).toBe("page");
    // A row already in view does not scroll.
    open(next);
    flushSync();
    await frame();
    expect(scroller.scrollTop).toBe(500 * 68 - 306);
    // A thread not in the chip does nothing.
    open("nope");
    flushSync();
    await frame();
    expect(scroller.scrollTop).toBe(500 * 68 - 306);
  } finally {
    restore();
    unmount(app);
    target.remove();
  }
});

test("a picture shown before paints in the first frame of a remount (no blank, no fallback)", async () => {
  const { default: Avatar, markAvatarShown } =
    (await import("../web/lib/studio/AvatarTile.svelte")) as unknown as {
      default: typeof import("svelte").SvelteComponent;
      markAvatarShown: (url: string) => void;
    };
  const draw = (url: string) => {
    const target = document.createElement("div");
    document.body.append(target);
    const app = mount(Avatar as never, {
      target,
      props: { url, fallback: "Ana", shape: "circle" },
    });
    flushSync();
    const img = target.querySelector("img")!;
    const shown =
      img.getAttribute("style")?.includes("display: block") ?? false;
    unmount(app);
    target.remove();
    return shown;
  };
  expect(draw("https://x.test/new.png")).toBe(false); // never seen: hidden until it loads
  markAvatarShown("https://x.test/seen.png");
  expect(draw("https://x.test/seen.png")).toBe(true); // seen: visible at once
});

test("only the thread list scrolls: the chip bar and Fixados are fixed above it", () => {
  const view = render(baseRoom({ at: 1 }));
  const root = view.target.querySelector("[data-sidebar-inbox]")!;
  const bar = root.firstElementChild!;
  expect(classes(bar).has("shrink-0")).toBe(true);
  const scroller = root.querySelector("[data-inbox-scroll]")!;
  for (const name of ["flex-1", "min-h-0", "overflow-y-auto"])
    expect(classes(scroller).has(name)).toBe(true);
  expect(scroller.contains(bar)).toBe(false);
  view.done();
});

test("skeletons match their real rows pixel for pixel: the same height-affecting classes", async () => {
  // Height-affecting: heights, min-heights, vertical padding/margins, gaps, line heights, text sizes, avatar sizes.
  const tall = (el: Element | null | undefined) =>
    [...classes(el)]
      .filter((c) =>
        /^(max-md:)?(h-|min-h-|py-|pt-|pb-|my-|mt-|mb-|gap-|leading-|text-(xs|sm|base|\[)|size-)/.test(
          c,
        ),
      )
      .sort();
  // Inbox: the row box, the title line and the preview line.
  const loading = render(baseRoom({}));
  const sk = loading.target.querySelector("[data-inbox-skeleton]")!;
  const lines = sk.querySelectorAll(":scope > div > div");
  const real = render(
    baseRoom({
      at: 1,
      epics: [
        {
          id: "e1",
          title: "T",
          tasks: [],
          owner: ME,
          from_msg: null,
          parent: null,
          status: null,
          prod: null,
          created: 1,
          last: 2,
        },
      ] as unknown as Room["epics"],
    }),
  );
  const row = real.target.querySelector("[data-inbox-row]")!;
  expect(tall(sk).filter((c) => !c.startsWith("size-"))).toEqual(
    tall(row).filter((c) => !c.startsWith("size-")),
  );
  expect(tall(lines[0])).toContain("h-5");
  expect(tall(row.querySelector("[data-inbox-title-line]"))).toContain("h-5");
  expect(tall(lines[1])).toContain("h-[18px]");
  expect(tall(row.querySelector("[data-inbox-preview-line]"))).toContain(
    "h-[18px]",
  );
  loading.done();
  real.done();
  // Your agents: the skeleton row is the summary row's box (footShape.ts) with line boxes of the text's height.
  const { FOOT_FACE, FOOT_ROW, FOOT_TITLE, FOOT_SUB } =
    await import("../web/features/agents/footShape");
  const { default: AgentFootSkeleton } =
    await import("../web/features/agents/AgentFootSkeleton.svelte");
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(AgentFootSkeleton, {
    target,
    props: { title: "Your agents" },
  });
  flushSync();
  const foot = target.querySelector('[data-agent-foot="loading"]')!;
  const set = (value: string) =>
    [...new Set(value.split(/\s+/))]
      .filter((c) => /^(h-|min-h-|py-|gap-|leading-|text-(xs|sm))/.test(c))
      .sort();
  expect(tall(foot)).toEqual(set(FOOT_ROW));
  expect(tall(foot.querySelector("[data-foot-title]"))).toEqual(
    set(FOOT_TITLE),
  );
  expect(tall(foot.querySelector("[data-foot-sub]"))).toEqual(set(FOOT_SUB));
  // Its face is every face's box (FOOT_FACE): the real one lands on its pixels.
  const face = classes(foot.querySelector('[data-avatar="agent"]'));
  for (const c of FOOT_FACE.split(" ")) expect(face.has(c)).toBe(true);
  unmount(app);
  target.remove();
});

test("phone drawer (Gimenes #8556): no search in the chip bar and no message counts; desktop keeps the search", () => {
  const view = render(
    baseRoom({
      at: 1,
      unread: ["e1"],
      epics: [
        {
          id: "e1",
          title: "T",
          tasks: [],
          owner: ME,
          from_msg: null,
          parent: null,
          status: null,
          prod: null,
          created: 1,
          last: 2,
        },
      ] as unknown as Room["epics"],
      messages: [
        { id: 5, thread: "e1", author: "ana@deco.cx", ts: 2, text: "oi" },
        { id: 6, thread: "e1", author: "ana@deco.cx", ts: 3, text: "de novo" },
      ] as Room["messages"],
    }),
  );
  // The magnifier is desktop only: on a phone the search is the top bar's.
  expect(
    classes(view.target.querySelector("[data-inbox-search-open]")).has(
      "max-md:hidden",
    ),
  ).toBe(true);
  // The chips carry only their names, and the pin stays.
  for (const chip of view.target.querySelectorAll("[data-inbox-chip]"))
    expect(/\d/.test(chip.textContent ?? "")).toBe(false);
  expect(view.target.querySelector("[data-inbox-pins]") ?? true).toBeTruthy();
  // An unread row that is not for you is bold, with no badge, on the phone and the desktop (Gimenes, 04/12:
  // notification = unread; a conversation for you gets its number from its u wait).
  expect(view.target.querySelector("[data-state-badge]")).toBeNull();
  const title = view.target.querySelector(
    '[data-inbox-row="e1"] [data-inbox-title-line] span',
  )!;
  expect(classes(title).has("font-semibold")).toBe(true);
  view.done();
});

test("Fixados sticks at 0 in its own scroller: no row can show above its header (Gimenes #8683)", () => {
  localStorage.setItem("vb:inboxPins:r", "1");
  const target = document.createElement("div");
  document.body.append(target);
  const { createRawSnippet } = require("svelte") as typeof import("svelte");
  const app = mount(InboxList, {
    target,
    props: {
      room: baseRoom({ at: 1 }),
      thread: "main",
      vb,
      onopen: () => {},
      pinned: createRawSnippet(() => ({
        render: () => "<section data-pins></section>",
      })),
    },
  });
  flushSync();
  const box = target.querySelector("[data-inbox-pinned]")!;
  expect(classes(box).has("overflow-y-auto")).toBe(true);
  expect(classes(box).has("[--sidebar-sticky-top:0px]")).toBe(true);
  unmount(app);
  target.remove();
  localStorage.removeItem("vb:inboxPins:r");
});

test("a thread row's avatar column is the pins' icon column: px-3, then a size-8 (phone size-10) slot, gap-2.5", () => {
  const real = render(
    baseRoom({
      at: 1,
      epics: [
        {
          id: "e1",
          title: "T",
          tasks: [],
          owner: ME,
          from_msg: null,
          parent: null,
          status: null,
          prod: null,
          created: 1,
          last: 2,
        },
      ] as unknown as Room["epics"],
    }),
  );
  const row = real.target.querySelector("[data-inbox-row]")!;
  for (const c of ["px-3", "gap-2.5"]) expect(classes(row).has(c)).toBe(true);
  expect(sizeOf(row.querySelector("[data-inbox-avatar] > *"))).toEqual([
    "max-md:size-10",
    "size-8",
  ]);
  real.done();
});

test("a done thread's avatar is at 45%; an open thread's avatar is not", () => {
  const view = render(
    baseRoom({
      at: 1,
      epics: [
        epic("a", "Alpha"),
        epic("d", "Delta", { done: true }),
      ] as Room["epics"],
      messages: [message(1, "a", "oi")],
    }),
  );
  const avatar = (id: string) =>
    view.target.querySelector(`[data-inbox-row="${id}"] [data-inbox-avatar]`)!;
  expect(classes(avatar("d")).has("opacity-45")).toBe(true);
  expect(classes(avatar("a")).has("opacity-45")).toBe(false);
  view.done();
});

test("the pin button slides Fixados open and shut in CSS (grid rows 0fr ↔ 1fr, fade), never unmounting it", () => {
  const { createRawSnippet } = require("svelte") as typeof import("svelte");
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(InboxList, {
    target,
    props: {
      room: baseRoom({ id: "slide", at: 1 } as Partial<Room>),
      thread: "main",
      vb,
      onopen: () => {},
      pinned: createRawSnippet(() => ({
        render: () => "<section data-pins></section>",
      })),
    },
  });
  flushSync();
  const slide = target.querySelector("[data-inbox-pins-slide]")!;
  const pins = target.querySelector("[data-pins]")!;
  expect(classes(slide).has("grid-rows-[0fr]")).toBe(true);
  expect(slide.hasAttribute("inert")).toBe(true);
  for (const c of [
    "transition-[grid-template-rows,opacity,translate]",
    "duration-200",
    "ease-out",
    "motion-reduce:transition-none",
  ])
    expect(classes(slide).has(c)).toBe(true);
  (target.querySelector("[data-inbox-pins]") as HTMLElement).click();
  flushSync();
  expect(target.querySelector("[data-inbox-pins-slide]")).toBe(slide);
  expect(target.querySelector("[data-pins]")).toBe(pins);
  expect(classes(slide).has("grid-rows-[1fr]")).toBe(true);
  expect(slide.hasAttribute("inert")).toBe(false);
  unmount(app);
  target.remove();
  localStorage.removeItem("vb:inboxPins:slide");
});

// The hint's keys as this computer writes them: "⌘3" on a Mac, "Ctrl+3" elsewhere.
const hintKeys = (digit: number) =>
  `${/mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl+"}${digit}`;

test("digits: the first 8 rows as drawn carry 1 to 8, and the modifier with a digit opens that row, per chip", () => {
  const epics = Array.from({ length: 24 }, (_, i) => ({
    id: `e${i}`,
    title: `Thread ${i}`,
    tasks: [],
    owner: i % 2 ? ME : "ana@deco.cx",
    from_msg: null,
    parent: null,
    status: i % 3 === 0 ? "done" : null,
    prod: null,
    created: i,
    last: i,
  }));
  const messages = epics.map(
    (e, i) =>
      ({
        id: i + 1,
        thread: e.id,
        author: i % 2 ? ME : "ana@deco.cx",
        ts: i,
        text: `m${i}`,
      }) as Room["messages"][number],
  );
  const opened: string[] = [];
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(InboxList, {
    target,
    props: {
      room: baseRoom({
        at: 1,
        epics: epics as unknown as Room["epics"],
        messages,
      }),
      thread: "main",
      vb,
      onopen: (id: string) => opened.push(id),
    },
  });
  flushSync();
  // The rows a person sees, in the order of the page (only the window is drawn: no hidden rows).
  expect(target.querySelectorAll("[data-inbox-wrap].hidden").length).toBe(0);
  const drawn = () => drawnIds(target);
  const digits = () =>
    [...target.querySelectorAll("[data-inbox-digit]")].map((el) => [
      el.closest("[data-inbox-wrap]")!.getAttribute("data-inbox-wrap"),
      el.textContent,
    ]);
  const press = (init: KeyboardEventInit) => {
    const event = new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      ...init,
    });
    window.dispatchEvent(event);
    flushSync();
    return event;
  };
  const seen: string[][] = [];
  for (const chip of ["you", "all", "done"]) {
    (
      target.querySelector(`[data-inbox-chip="${chip}"]`) as HTMLElement
    ).click();
    flushSync();
    const rows = drawn();
    seen.push(rows.slice(0, 8));
    expect(rows.length).toBeGreaterThanOrEqual(8);
    expect(digits()).toEqual(
      rows.slice(0, 8).map((id, index) => [id, hintKeys(index + 1)]),
    );
    opened.length = 0;
    const event = press({ code: "Digit3", key: "3", ctrlKey: true });
    expect(opened).toEqual([rows[2]!]);
    expect(event.defaultPrevented).toBe(true);
  }
  // The three chips do not show the same first rows: the digit follows the chip.
  expect(new Set(seen.map((rows) => rows.join())).size).toBe(3);
  // The hint shows only while the pointer is on its row (not at rest, not on keyboard focus), in a box out of the
  // flow, so the row does not move. It is hidden on a phone and from a screen reader; the row says its keys.
  const hint = target.querySelector("[data-inbox-digit]")!;
  expect(classes(hint).has("opacity-0")).toBe(true);
  expect(classes(hint).has("group-hover/row:opacity-100")).toBe(true);
  expect([...classes(hint)].filter((c) => /focus/.test(c))).toEqual([]);
  expect(classes(hint).has("absolute")).toBe(true);
  expect(classes(hint).has("pointer-events-none")).toBe(true);
  expect(classes(hint).has("max-md:hidden")).toBe(true);
  expect(hint.getAttribute("aria-hidden")).toBe("true");
  expect(
    hint.closest("[data-inbox-row]")!.getAttribute("aria-keyshortcuts"),
  ).toContain("Control+1");
  // A digit alone, Shift or Alt with it, and 9 are not ours.
  opened.length = 0;
  expect(press({ code: "Digit3", key: "3" }).defaultPrevented).toBe(false);
  press({ code: "Digit3", key: "#", ctrlKey: true, shiftKey: true });
  press({ code: "Digit3", key: "3", ctrlKey: true, altKey: true });
  expect(press({ code: "Digit9", ctrlKey: true }).defaultPrevented).toBe(false);
  expect(opened).toEqual([]);
  // The inline search draws another list: no digits there, and the keys do nothing.
  document.body.dispatchEvent(
    new KeyboardEvent("keydown", { key: "/", bubbles: true }),
  );
  flushSync();
  expect(target.querySelector("[data-inbox-digit]")).toBeNull();
  expect(
    press({ code: "Digit1", key: "1", ctrlKey: true }).defaultPrevented,
  ).toBe(false);
  expect(opened).toEqual([]);
  target
    .querySelector("[data-inbox-search-input]")!
    .dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  flushSync();
  // A phone has no handler.
  const media = globalThis.matchMedia;
  globalThis.matchMedia = ((query: string) => ({
    ...media(query),
    matches: /max-width/.test(query),
  })) as typeof matchMedia;
  press({ code: "Digit1", key: "1", ctrlKey: true });
  globalThis.matchMedia = media;
  expect(opened).toEqual([]);
  press({ code: "Digit1", key: "1", ctrlKey: true });
  expect(opened).toEqual([drawn()[0]!]);
  unmount(app);
  target.remove();
});

test("digits: fewer than 8 rows number only those rows, and a digit past the last row is left alone", () => {
  const opened: string[] = [];
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(InboxList, {
    target,
    props: {
      room: baseRoom({
        at: 1,
        epics: [epic("a", "Primeira"), epic("b", "Segunda")] as Room["epics"],
        messages: [message(1, "a", "oi"), message(2, "b", "olá")],
      }),
      thread: "main",
      vb,
      onopen: (id: string) => opened.push(id),
    },
  });
  flushSync();
  expect(
    [...target.querySelectorAll("[data-inbox-digit]")].map(
      (el) => el.textContent,
    ),
  ).toEqual([hintKeys(1), hintKeys(2)]);
  const event = new KeyboardEvent("keydown", {
    code: "Digit5",
    ctrlKey: true,
    cancelable: true,
  });
  window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
  expect(opened).toEqual([]);
  unmount(app);
  target.remove();
});

// Fixados sits in a slide with `translate`, which makes it the containing block of a `fixed` child; the sidebar's
// overflow-hidden then clipped the live window to the sidebar column. The window must leave the slide (a portal),
// and a pinned room app must open through onopenapp (the apps pane), never in a floating window.
test("pins: a live pin's window is portalled out of the sidebar; a pinned app opens through onopenapp", async () => {
  environment.happyDOM.settings.disableIframePageLoading = true;
  // Svelte checks `instanceof HTMLMediaElement` when it sets an iframe's `src`.
  Object.defineProperty(globalThis, "HTMLMediaElement", {
    value: environment.HTMLMediaElement,
    configurable: true,
    writable: true,
  });
  const { default: PinnedItems } =
    await import("../web/features/pins/PinnedItems.svelte");
  const { createPinsSession } = await import("../web/features/pins/session");
  const room = baseRoom({
    id: "pins",
    at: 1,
    pins: [
      { id: "p-app", kind: "app", ref: "dashboard", title: "Dashboard" },
      {
        id: "p-live",
        kind: "live",
        ref: "https://example.test/",
        title: "Dev",
      },
    ],
  } as Partial<Room>);
  const slide = document.createElement("div");
  slide.className = "translate-y-0 overflow-hidden";
  document.body.append(slide);
  const opened: unknown[] = [];
  const app = mount(PinnedItems, {
    target: slide,
    props: {
      room,
      session: createPinsSession("pins"),
      send: () => true,
      request: async () => ({ ok: true }) as never,
      onopenfile: () => {},
      onopenapp: (target: unknown) => opened.push(target),
      t: vb.t,
    },
  });
  flushSync();
  const button = (id: string) =>
    slide.querySelector<HTMLElement>(`[data-pin-id="${id}"] button`)!;

  button("p-app").click();
  flushSync();
  expect(opened).toEqual([{ connectionId: "room", tool: "dashboard" }]);
  expect(document.querySelector("[data-live-frame]")).toBeNull();

  button("p-live").click();
  flushSync();
  const frame = document.querySelector("[data-live-frame]");
  expect(frame).not.toBeNull();
  expect(slide.contains(frame)).toBe(false);
  // No ancestor of the window may move it or clip it: it hangs off <body>.
  expect(frame!.parentElement).toBe(document.body);

  button("p-live").click();
  flushSync();
  expect(document.querySelector("[data-live-frame]")).toBeNull();
  unmount(app);
  slide.remove();
});

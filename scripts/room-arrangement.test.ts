import { expect, test } from "bun:test";
import type { Snippet } from "svelte";
import { arrange } from "../web/features/room-layout/frame/arrange";
import type {
  RoomLayoutProps,
  RoomLayoutState,
} from "../web/features/room-layout/types";

const drawn = (() => {}) as unknown as Snippet;
const computer: RoomLayoutState = {
  pane: "doc",
  sheet: null,
  overThreads: false,
  documentVisible: false,
  sidebarCollapsed: false,
  sidebarPeek: false,
  mobile: false,
  closingUnconfirmed: false,
  presentedSheet: null,
  columnSliding: null,
  documentWidth: 380,
  documentMaximum: 620,
  resizing: false,
  active: true,
  animationUnavailable: false,
};
const phone: RoomLayoutState = { ...computer, mobile: true };
const room = (
  view: Partial<RoomLayoutState>,
  given: Partial<RoomLayoutProps> = {},
  seen: Partial<Parameters<typeof arrange>[2]> = {},
) =>
  arrange({ ...computer, ...view }, given, {
    expanded: false,
    banner: false,
    ...seen,
  });

test("a computer: the chat scrolls under the bar only with nothing between them", () => {
  expect(room({}).under).toBe(true);
  expect(room({}, {}, { banner: true }).under).toBe(false);
  expect(room({}, { stage: drawn }).under).toBe(false);
  expect(room({}, { overlayOpen: true }).under).toBe(false);
  expect(room(phone).under).toBe(false);
});

test("a computer: the closed threads bar peeks, and a room with no bar of its own does not", () => {
  const closed = { sidebarCollapsed: true, sidebarPeek: true };
  expect(room(closed)).toMatchObject({ closedBar: true, peeking: true });
  expect(room({ sidebarPeek: true }).peeking).toBe(false);
  expect(room(closed, { noSidebar: true })).toMatchObject({
    threadsBar: false,
    peeking: false,
  });
});

test("a computer: the card goes when the column comes, and keeps its place while the column slides", () => {
  const idle = { idle: drawn };
  expect(room({}, idle)).toMatchObject({ carded: true, split: false });
  expect(room({ documentVisible: true }, idle)).toMatchObject({
    carded: false,
    split: true,
    reserveCardWidth: false,
  });
  expect(room({ columnSliding: "close" }, idle)).toMatchObject({
    carded: false,
    columnShown: true,
    reserveCardWidth: true,
  });
});

test("Expand needs an open column", () => {
  const open = { documentVisible: true },
    expanded = { expanded: true };
  expect(room(open, {}, expanded)).toMatchObject({ focus: true, bare: true });
  expect(room({}, {}, expanded).focus).toBe(false);
  expect(room(open, { overlayOpen: true }, expanded).focus).toBe(false);
  expect(room({ ...phone, ...open }, {}, expanded).focus).toBe(false);
});

test("a phone: the message box stays under the doc where there is no foot bar, or where you can write", () => {
  const doc = { ...phone, sheet: "doc" as const };
  expect(room(doc)).toMatchObject({ underDoc: true, sheeted: true });
  expect(room(doc, { tabbar: drawn })).toMatchObject({
    tabs: true,
    underDoc: false,
  });
  const phoneBar = {
    row: drawn,
    composing: false,
    talk: false,
    writes: true,
  };
  expect(room(doc, { phoneBar }).underPane).toBe(true);
  expect(
    room(doc, { phoneBar: { ...phoneBar, writes: false } }).underPane,
  ).toBe(false);
  expect(room({ ...phone, sheet: "side" }, { phoneBar })).toMatchObject({
    underPane: false,
    threadsShown: true,
  });
});

test("the phone's bar is under a list and a pane, not under a conversation or the search", () => {
  const phoneBar = {
      row: drawn,
      composing: false,
      talk: false,
      writes: true,
    },
    doc = { ...phone, sheet: "doc" as const },
    search = { ...doc, pane: "search" as const };
  expect(room(doc, { phoneBar }).bar).toBe(true);
  expect(room({ ...phone, sheet: "side" }, { phoneBar }).bar).toBe(true);
  expect(room(doc, { phoneBar: { ...phoneBar, composing: true } }).bar).toBe(
    false,
  );
  expect(
    room(phone, { phoneBar: { ...phoneBar, composing: true, talk: true } }),
  ).toMatchObject({ bar: false, talk: true, searching: false });
  // Nor where you cannot write: no field takes the bar's place there.
  expect(
    room(phone, { phoneBar: { ...phoneBar, talk: true, writes: false } }).bar,
  ).toBe(false);
  expect(room(search, { phoneBar })).toMatchObject({
    bar: false,
    searching: true,
  });
  // Without the phone's bar the search keeps today's foot bar.
  expect(room(search, { tabbar: drawn })).toMatchObject({
    bar: true,
    searching: false,
  });
});

test("a read-only room conversation keeps its tabs below the notice", () => {
  const phoneBar = {
    row: drawn,
    composing: false,
    talk: true,
    writes: false,
    rowInConversation: true,
  };
  expect(room(phone, { phoneBar })).toMatchObject({
    bar: true,
    rowInConversation: true,
  });
  expect(room(phone, { phoneBar: { ...phoneBar, composing: true } }).bar).toBe(
    false,
  );
});

test("a computer has no foot bar", () => {
  const phoneBar = {
    row: drawn,
    composing: true,
    talk: false,
    writes: true,
  };
  expect(room({}, { phoneBar, tabbar: drawn })).toMatchObject({
    tabs: false,
    phoneBar: false,
    composing: false,
  });
});

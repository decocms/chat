import { expect, test } from "bun:test";
import {
  closeTab,
  nextAfterClose,
  openTab,
  sidePanelExtra,
  sidePanelItems,
  sidePanelTabs,
} from "../web/features/room-shell/sidePanel";

const room = sidePanelItems({ conversation: false, solo: false, en: false });
const panes = (items: readonly { pane: string }[]) =>
  items.map((item) => item.pane);

test("the card lists every pane of a room, with its name: nothing hidden (AGENTS.md, rule 14)", () => {
  expect(panes(room)).toEqual(["doc", "files", "apps", "reminders", "people"]);
  expect(room.map((item) => item.label)).toEqual([
    "Doc",
    "Arquivos",
    "Apps",
    "Lembretes",
    "Equipe",
  ]);
  expect(
    sidePanelItems({ conversation: false, solo: false, en: true }).map(
      (item) => item.label,
    ),
  ).toEqual(["Doc", "Files", "Apps", "Reminders", "Team"]);
});

test("a DM has no Doc and no Equipe; the smart Inbox has no Equipe; a file beside the chat has its own name", () => {
  expect(
    panes(sidePanelItems({ conversation: true, solo: false, en: false })),
  ).toEqual(["files", "apps", "reminders"]);
  expect(
    panes(sidePanelItems({ conversation: false, solo: true, en: false })),
  ).toEqual(["doc", "files", "apps", "reminders"]);
  const withFile = sidePanelItems({
    conversation: false,
    solo: false,
    en: false,
    sideFileName: "plano.md",
  });
  expect(withFile.at(-1)).toMatchObject({ pane: "view", label: "plano.md" });
});

test("the Doc counts its tasks and Lembretes its reminders", () => {
  const items = sidePanelItems({
    conversation: false,
    solo: false,
    en: false,
    tasks: { done: 2, total: 4 },
    reminders: 3,
  });
  expect(items.find((item) => item.pane === "doc")?.count).toBe("2/4");
  expect(items.find((item) => item.pane === "reminders")?.count).toBe("3");
  expect(items.find((item) => item.pane === "files")?.count).toBe("");
});

test("the open panel's tabs: what you opened, then Equipe always (Valls); + lists the rest", () => {
  const tabs = sidePanelTabs(room, ["files"], "files");
  expect(panes(tabs)).toEqual(["files", "people"]);
  expect(panes(sidePanelExtra(room, tabs))).toEqual([
    "doc",
    "apps",
    "reminders",
  ]);
  // Equipe opened first stays one tab.
  expect(panes(sidePanelTabs(room, [], "people"))).toEqual(["people"]);
  // A pane open by a link or the search shows as a tab too.
  expect(panes(sidePanelTabs(room, ["doc"], "apps"))).toEqual([
    "doc",
    "apps",
    "people",
  ]);
  // A DM has no Equipe tab, and no pane that the room does not have.
  const dm = sidePanelItems({ conversation: true, solo: false, en: false });
  expect(panes(sidePanelTabs(dm, ["doc", "files"], "files"))).toEqual([
    "files",
  ]);
});

test("adding and closing tabs; Equipe is never kept or closed as a list entry", () => {
  expect(openTab(["doc"], "files")).toEqual(["doc", "files"]);
  expect(openTab(["doc"], "doc")).toEqual(["doc"]);
  expect(openTab(["doc"], "people")).toEqual(["doc"]);
  expect(closeTab(["doc", "files"], "doc")).toEqual(["files"]);
  const tabs = sidePanelTabs(room, ["doc", "files"], "files");
  expect(nextAfterClose(tabs, "files")).toBe("doc");
  expect(nextAfterClose(tabs, "doc")).toBe("files");
  expect(nextAfterClose(sidePanelTabs(room, ["doc"], "doc"), "doc")).toBe(
    "people",
  );
});

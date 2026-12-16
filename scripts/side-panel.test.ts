import { expect, test } from "bun:test";
import {
  closeTab,
  nextAfterClose,
  openFromCard,
  openTab,
  sidePanelExtra,
  sidePanelItems,
  sidePanelTabs,
} from "../web/features/room-shell/sidePanel";
import { parseTeamWide } from "../web/features/room-layout/teamWide";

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

test("the chips: what you opened, then the open pane; + lists the rest", () => {
  const chips = sidePanelTabs(room, ["files", "people"], "files");
  expect(panes(chips)).toEqual(["files", "people"]);
  expect(panes(sidePanelExtra(room, chips))).toEqual([
    "doc",
    "apps",
    "reminders",
  ]);
  // Equipe is a chip like the others: closed, it is not there.
  expect(panes(sidePanelTabs(room, ["doc"], "doc"))).toEqual(["doc"]);
  // A pane open by a link or the search shows as a chip too.
  expect(panes(sidePanelTabs(room, ["doc"], "apps"))).toEqual(["doc", "apps"]);
  // A DM has no pane that the room does not have.
  const dm = sidePanelItems({ conversation: true, solo: false, en: false });
  expect(panes(sidePanelTabs(dm, ["doc", "files"], "files"))).toEqual([
    "files",
  ]);
});

test("the card opens its pane with Equipe as the second chip (Valls); + adds only its pane", () => {
  expect(openFromCard(room, "doc")).toEqual(["doc", "people"]);
  expect(openFromCard(room, "people")).toEqual(["people"]);
  const dm = sidePanelItems({ conversation: true, solo: false, en: false });
  expect(openFromCard(dm, "files")).toEqual(["files"]);
  expect(openTab(["doc"], "files")).toEqual(["doc", "files"]);
  expect(openTab(["doc"], "doc")).toEqual(["doc"]);
});

test("every chip closes, Equipe too; the one before it shows, none left closes the panel", () => {
  expect(closeTab(["doc", "people"], "people")).toEqual(["doc"]);
  const chips = sidePanelTabs(room, ["doc", "files"], "files");
  expect(nextAfterClose(chips, "files")).toBe("doc");
  expect(nextAfterClose(chips, "doc")).toBe("files");
  expect(nextAfterClose(sidePanelTabs(room, ["doc"], "doc"), "doc")).toBe(
    undefined,
  );
});

test("the Equipe preview option is a, b or none (?team=a|b|off)", () => {
  expect(parseTeamWide("a")).toBe("a");
  expect(parseTeamWide("b")).toBe("b");
  expect(parseTeamWide("off")).toBe(null);
  expect(parseTeamWide(null)).toBe(null);
});

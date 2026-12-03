// The runner's agents in the Herdr desktop app (cli/appSpace.ts): each terminal of the runner with no space goes in
// its room's space: the space with the room's name, else the one that holds the room's folder, else a new one.
import { expect, test } from "bun:test";
import { hookReviewPaneName, placement, spaceName, type AppSpace } from "../cli/appSpace";

const spaces: AppSpace[] = [
  { id: "spa1", name: "deco-chat-product", folder: "/Users/x/Projects/chat-product" },
  { id: "spa2", name: "Paguemenos", folder: "/Users/x/Projects/other" },
];
const id = () => "spaNEW";

test("a terminal that already has a space stays where it is", () => {
  expect(placement("Paguemenos", "/Users/x/Projects/paguemenos", "spa9", spaces, id)).toEqual({ do: "none", why: "it already has a space" });
});

test("the space with the room's name wins, also over a space in the room's folder", () => {
  expect(placement("paguemenos ", "/Users/x/Projects/chat-product", null, spaces, id)).toMatchObject({ do: "place", space: "spa2", create: false });
});

test("else the space that holds the room's folder", () => {
  expect(placement("deco.chat", "/Users/x/Projects/chat-product", null, spaces, id)).toMatchObject({ do: "place", space: "spa1", name: "deco-chat-product", create: false });
});

test("else a new space, named after the room", () => {
  expect(placement("Electrolux - PREPS", "/Users/x/Projects/electrolux", undefined, spaces, id)).toEqual({ do: "place", space: "spaNEW", name: "Electrolux - PREPS", create: true, why: "no space for the room yet, a new one" });
  expect(placement("x".repeat(60), "/f", null, [], id)).toMatchObject({ name: "x".repeat(40) });
});

test("a long title matches its cut space name", () => {
  const long = `${"Room ".repeat(10)}end`;
  expect(placement(long, "/nowhere", null, [{ id: "spaL", name: spaceName(long), folder: "/a" }], id)).toMatchObject({ space: "spaL", create: false });
});

test("no spaces (the app shows none yet): a new one", () => {
  expect(placement("Gimenes", "/Users/x/Projects/gimenes", null, [], id)).toMatchObject({ do: "place", create: true });
});

test("the hook review notice restores the pane's name after the prompt closes", () => {
  const named = hookReviewPaneName("Codex de teste", "pt", true);
  expect(named).toBe("Revisar hooks do Codex · Codex de teste");
  expect(hookReviewPaneName(named, "pt", true)).toBe(named);
  expect(hookReviewPaneName(named, "en", false)).toBe("Codex de teste");
  expect(hookReviewPaneName("Review Codex hooks", "pt", false)).toBe("");
});

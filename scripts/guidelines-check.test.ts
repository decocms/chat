import { expect, test } from "bun:test";
import { sameButCase } from "./guidelines-check";

test("paths that differ only in case", () => {
  expect(
    sameButCase(["web/panel/CopyDoc.svelte", "web/panel/copyDoc.svelte.ts"]),
  ).toEqual([["web/panel/CopyDoc.svelte", "web/panel/copyDoc.svelte.ts"]]);
  expect(sameButCase(["web/Panel/a.ts", "web/panel/b.ts"])).toEqual([
    ["web/Panel", "web/panel"],
  ]);
});

test("names that differ in more than case", () => {
  expect(
    sameButCase([
      "web/panel/CopyDoc.svelte",
      "web/panel/docCopy.svelte.ts",
      "web/panel/copyDoc.ts",
      "web/panel/copyDoc.test.ts",
    ]),
  ).toEqual([]);
});

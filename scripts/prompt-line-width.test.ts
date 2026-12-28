// The prompt line never widens what holds it (Pamela, thread 84a670d1): the "Bem-vindo" modal's grid had an `auto`
// column, so the prompt's one-line width (thousands of px) became the modal's width and it scrolled sideways. Every
// Dialog now has one minmax(0,1fr) column, and PromptLine has no intrinsic width (contain:inline-size), so only the
// prompt is cut.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("every Dialog has one column that can shrink", () => {
  expect(read("web/lib/studio/DialogContent.svelte")).toContain(
    "grid w-full grid-cols-[minmax(0,1fr)]",
  );
});

test("the prompt line has no intrinsic width", () => {
  expect(read("web/features/welcome/PromptLine.svelte")).toContain(
    "flex w-full min-w-0 gap-2 [contain:inline-size]",
  );
});

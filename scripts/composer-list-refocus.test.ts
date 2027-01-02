// The list of people under what you type after @. It closes a moment after the field loses the focus; a focus that
// comes back in that moment keeps it (web/features/composer/form/suggestions.svelte.ts).
//   bun test scripts/composer-list-refocus.test.ts
import { expect, test } from "bun:test";
import { FieldParts } from "../web/features/composer/field/field.svelte";
import { Suggestions } from "../web/features/composer/form/suggestions.svelte";

const { effect_root } = (await import("svelte/internal/client")) as unknown as {
  effect_root(run: () => void): () => void;
};

test("the list of people stays when the focus comes back at once, and closes when it does not", async () => {
  let list!: Suggestions, field!: FieldParts;
  const state = { caret: 1, selectionEnd: 1, waiting: false, dictating: false };
  // The field listens to the page; nothing here presses a key.
  const page = globalThis as unknown as Record<string, unknown>,
    before = { document: page.document, window: page.window };
  page.document = new EventTarget();
  page.window = new EventTarget();
  const stop = effect_root(() => {
    list = new Suggestions({
      props: {
        hidden: false,
        vb: { knownNames: {} },
        room: {
          id: "r1",
          me: "ana@x.test",
          members: ["ana@x.test", "bia@x.test"],
          epics: [],
          suggestions: [],
        },
      },
      draft: { text: "@" },
      field: state,
      gate: { active: true, allowed: true },
    } as unknown as ConstructorParameters<typeof Suggestions>[0]);
    // As ComposerForm.svelte gives them to the field.
    field = new FieldParts({
      state,
      value: "@",
      enabled: () => true,
      links: () => [],
      mention: () => true,
      onfocusfield: list.stay,
      onblurfield: () => list.leave(),
    } as unknown as ConstructorParameters<typeof FieldParts>[0]);
  });
  try {
    field.focus();
    expect(list.count).toBeGreaterThan(0);
    field.blur();
    field.focus();
    await Bun.sleep(150);
    expect(list.count).toBeGreaterThan(0);
    field.blur();
    await Bun.sleep(150);
    expect(list.count).toBe(0);
  } finally {
    stop();
    Object.assign(page, before);
  }
});

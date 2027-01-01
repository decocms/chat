// When the composer's form acts on a press (web/features/composer/form/gate.svelte.ts). While a dictation ends, its
// last words are still on their way into the field: a press in the form waits, and the form's own send goes on.
//   bun test scripts/composer-form-gate.test.ts
import { expect, test } from "bun:test";
import { FormGate } from "../web/features/composer/form/gate.svelte";

const { effect_root, flush } =
  (await import("svelte/internal/client")) as unknown as {
    effect_root(run: () => void): () => void;
    flush(): void;
  };
const ME = "ana@x.test";
class Element {
  isConnected = true;
}
const press = (currentTarget: unknown = new Element()) =>
  ({ currentTarget }) as Event;

function withGate(run: (gate: FormGate, field: { waiting: boolean }) => void) {
  const before = globalThis.HTMLElement;
  globalThis.HTMLElement = Element as unknown as typeof HTMLElement;
  const field = { waiting: false };
  let gate!: FormGate;
  const stop = effect_root(() => {
    gate = new FormGate({
      props: {
        room: { me: ME, members: [ME], epics: [], suggestions: [] },
        thread: "main",
      },
      draft: { error: null },
      entry: { available: () => true },
      field,
    } as unknown as ConstructorParameters<typeof FormGate>[0]);
  });
  gate.root = new Element() as unknown as HTMLElement;
  flush();
  try {
    run(gate, field);
  } finally {
    stop();
    globalThis.HTMLElement = before;
  }
  // The form is gone: nothing in it acts.
  expect(gate.open()).toBe(false);
}

test("a press while a dictation ends does nothing, and the next one counts", () => {
  withGate((gate, field) => {
    expect(gate.open(press())).toBe(true);
    field.waiting = true;
    expect(gate.open(press())).toBe(false);
    // The send that waited for the words has no press of its own.
    expect(gate.open()).toBe(true);
    field.waiting = false;
    expect(gate.open(press())).toBe(true);
  });
});

test("a press on a button that left the page does nothing", () => {
  withGate((gate) => {
    const gone = new Element();
    gone.isConnected = false;
    expect(gate.open(press(gone))).toBe(false);
    expect(gate.open(press(null))).toBe(false);
  });
});

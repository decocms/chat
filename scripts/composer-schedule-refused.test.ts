// "Programar envio" that the server refuses after you left the room: the answer still says why.
//   bun test scripts/composer-schedule-refused.test.ts
import { expect, test } from "bun:test";
import { FormSend } from "../web/features/composer/form/send.svelte";
import { composerError } from "../web/features/composer/model";

// The browser build's, as the module under test (scripts/svelte-modules.ts).
const { effect_root, flush } =
  (await import("svelte/internal/client")) as unknown as {
    effect_root(run: () => void): () => void;
    flush(): void;
  };
const t = (text: string) => text;

test("a refusal that comes after the room is gone says why", async () => {
  let schedule: (at: number) => Promise<string | null> = async () => null;
  let refuse: (code: string) => void = () => {};
  let here = true;
  const props = {
    // What Svelte gives for a prop whose parent is gone.
    get vb() {
      return here ? { t, locale: "en" } : undefined;
    },
    room: { members: [] },
    thread: "t1",
    schedule: {
      attach: (run: typeof schedule) => void (schedule = run),
      scheduled: () => {},
    },
  };
  const close = effect_root(() => {
    new FormSend({
      props,
      draft: { text: "oi", quotes: [], attachments: [] },
      entry: {
        schedule: () => new Promise((resolve) => (refuse = resolve)),
      },
      field: { focus: () => {} },
      gate: { open: () => true, active: true },
      invites: { namedIn: () => [], clear: () => {} },
    } as unknown as ConstructorParameters<typeof FormSend>[0]);
  });
  flush();
  const answer = schedule(1);
  here = false;
  refuse("offline");
  expect(await answer).toBe(composerError("offline", t));
  close();
});

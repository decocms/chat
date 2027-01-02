/** The call's notices in the composer's slot: each one is said once, and the same reason again is said again. */
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { createCallToasts } from "../web/features/call/stage/toasts.svelte";
import type { CallSession, CallView } from "../web/features/call/session";
import { snackbar } from "../web/features/snackbar/store";

// The browser build of Svelte, as scripts/svelte-modules.ts compiles our rune modules.
const {
  effect_root: effectRoot,
  flush,
  state,
  get,
  set,
} = await import("svelte/internal/client");

let said: [text: string, tone: string | undefined][] = [];
let spy: { mockRestore(): void };
beforeEach(() => {
  said = [];
  spy = spyOn(snackbar, "notice").mockImplementation(
    (text, _ms, _action, options) => said.push([text, options?.tone]),
  );
});
afterEach(() => spy.mockRestore());

/** The stage of one call. `draw` draws it again, as when it opens or closes. */
function call() {
  const view = state({ error: "", notice: null, speaking: [] });
  const draw = () => {
    const stop = effectRoot(() =>
      createCallToasts(
        () => ({ call: {} as CallSession, t: (text: string) => text }),
        () => get(view) as CallView,
      ),
    );
    flush();
    return stop;
  };
  const change = (next: Partial<CallView>) => {
    set(view, { ...(get(view) as CallView), ...next });
    flush();
  };
  return { draw, change };
}
const ALONE = "Ninguém mais na call para ver sua tela.",
  FAILED = "Não deu para compartilhar a tela.";

test("a notice is said once while people speak, and when the stage is drawn again", () => {
  const here = call();
  const close = here.draw();
  here.change({ notice: { why: "alone" } });
  for (const who of ["ana", "bia", "ana"]) here.change({ speaking: [who] });
  close();
  const again = here.draw();
  here.change({ speaking: [] });
  expect(said).toEqual([[ALONE, "info"]]);
  again();
});

test("the same reason a second time is a new notice", () => {
  const here = call();
  const close = here.draw();
  here.change({ notice: { why: "failed" } });
  here.change({ notice: { why: "failed" } });
  here.change({ notice: null });
  here.change({ notice: { why: "alone" } });
  expect(said).toEqual([
    [FAILED, "failed"],
    [FAILED, "failed"],
    [ALONE, "info"],
  ]);
  close();
});

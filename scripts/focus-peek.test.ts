// The line over a pane that hides the chat (web/features/room-shell/status/peek.svelte.ts): your own message shows a
// receipt for 4 s, then the line is the agent's at work. An update of your account in that time changes nothing.
//   bun test scripts/focus-peek.test.ts
import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import type { ChatMessage, ChatProps } from "../web/app/chatTypes";
import { createCell } from "../web/lib/cell.svelte";
import { FocusPeek } from "../web/features/room-shell/status/peek.svelte";

// The browser build's, as the modules under test (scripts/svelte-modules.ts).
const { effect_root, flush } =
  (await import("svelte/internal/client")) as unknown as {
    effect_root(run: () => void): () => void;
    flush(): void;
  };
/** A clock that only the test moves. Its own, not bun's: that one goes through the `setTimeout` of the process, and
 *  another test file can have left its own there. */
let now = 0;
let jobs = new Map<number, { at: number; run: () => void }>();
function pass(ms: number) {
  now += ms;
  for (const [id, { at, run }] of [...jobs])
    if (at <= now) {
      jobs.delete(id);
      run();
    }
}
beforeEach(() => {
  now = 1_000_000;
  jobs = new Map();
  let last = 0;
  const clock = globalThis as unknown as Record<string, () => unknown>;
  const replace = (name: string, by: unknown) =>
    spyOn(clock, name).mockImplementation(by as () => unknown);
  replace("setTimeout", (run: () => void, ms = 0) => {
    jobs.set(++last, { at: now + ms, run });
    return last;
  });
  replace("clearTimeout", (id: number) => void jobs.delete(id));
  // The 15 s of the agents at work: longer than this test.
  replace("setInterval", () => 0);
  replace("clearInterval", () => {});
  spyOn(Date, "now").mockImplementation(() => now);
});
afterEach(() => void mock.restore());
const ME = "ana@x.test",
  BOB = "bob@x.test";
const vb = {
  t: (text: string) => text,
  name: (email: string) => email,
} as Parameters<FocusPeek["line"]>[1];

for (const every of [0, 2_000])
  test(`your receipt goes after 4 s${every ? ", with an update of your account each 2 s" : ""}`, () => {
    const account = createCell({ me: { email: ME } });
    const list = createCell<readonly ChatMessage[]>([]);
    const room = {
      id: "r1",
      me: ME,
      members: [ME, BOB],
      messages: [
        { id: 1, ts: 999_000, thread: "main", author: BOB, text: "vai" },
      ],
      acks: [
        {
          msg_id: 1,
          ts: 999_500,
          status: "doing",
          who: "claude",
          email: BOB,
        },
      ],
      epics: [],
      online: [],
      typing: {},
    } as unknown as ChatProps["room"];
    let peek!: FocusPeek;
    const stop = effect_root(() => {
      peek = new FocusPeek({
        room,
        thread: "main",
        get list() {
          return list.current;
        },
        get me() {
          return account.current.me.email;
        },
      });
    });
    const line = () => JSON.stringify(peek.line(undefined, vb));
    try {
      flush();
      const working = line();
      expect(working).toContain("está trabalhando nisso");
      list.set([
        { id: 5, ts: 1_000_001, thread: "main", author: ME, text: "oi" },
      ] as unknown as ChatMessage[]);
      flush();
      const receipt = line();
      expect(receipt).toContain("oi");
      for (let ms = 1_000; ms <= 4_000; ms += 1_000) {
        expect(line()).toBe(receipt);
        pass(1_000);
        if (every && ms % every === 0) account.set({ me: { email: ME } });
        flush();
      }
      expect(line()).toBe(working);
    } finally {
      stop();
    }
  });

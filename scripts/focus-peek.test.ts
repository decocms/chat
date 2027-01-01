// The line over a pane that hides the chat (web/features/room-shell/status/peek.svelte.ts): your own message shows a
// receipt for 4 s, then the line is the agent's at work. An update of your account in that time changes nothing.
//   bun test scripts/focus-peek.test.ts
import { expect, jest, test } from "bun:test";
import type { ChatMessage, ChatProps } from "../web/app/chatTypes";
import { createCell } from "../web/lib/cell.svelte";
import { FocusPeek } from "../web/features/room-shell/status/peek.svelte";

// The browser build's, as the modules under test (scripts/svelte-modules.ts).
const { effect_root, flush } =
  (await import("svelte/internal/client")) as unknown as {
    effect_root(run: () => void): () => void;
    flush(): void;
  };
const ME = "ana@x.test",
  BOB = "bob@x.test";
const vb = {
  t: (text: string) => text,
  name: (email: string) => email,
} as Parameters<FocusPeek["line"]>[1];

for (const every of [0, 2_000])
  test(`your receipt goes after 4 s${every ? ", with an update of your account each 2 s" : ""}`, () => {
    jest.useFakeTimers({ now: 1_000_000 });
    const account = createCell({ me: { email: ME } });
    const list = createCell<readonly ChatMessage[]>([]);
    const room = {
      id: "r1",
      me: ME,
      members: [ME, BOB],
      messages: [],
      acks: [],
      epics: [],
      online: [],
      typing: {
        [BOB]: {
          thread: "main",
          kind: "agent",
          who: "claude",
          ts: 9_000_000,
          at: 1_000_000,
        },
      },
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
      list.set([
        { id: 5, ts: 1_000_001, thread: "main", author: ME, text: "oi" },
      ] as unknown as ChatMessage[]);
      flush();
      const receipt = line();
      expect(receipt).toContain("oi");
      expect(receipt).not.toBe(working);
      for (let ms = 1_000; ms <= 4_000; ms += 1_000) {
        expect(line()).toBe(receipt);
        jest.advanceTimersByTime(1_000);
        if (every && ms % every === 0) account.set({ me: { email: ME } });
        flush();
      }
      expect(line()).toBe(working);
    } finally {
      stop();
      jest.useRealTimers();
    }
  });

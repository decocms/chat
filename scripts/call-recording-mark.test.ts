/** What the stage says about the recording, in time: the wait for the recorder starts when the server asks for it. */
import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import type { CallPeer, Room } from "../shared/room";
import { recorderEmail } from "../shared/call";
import { createRecordingMark } from "../web/features/call/stage/recording.svelte";
import type { CallView } from "../web/features/call/session";

// The browser build of Svelte, as scripts/svelte-modules.ts compiles our rune modules.
const {
  effect_root: effectRoot,
  flush,
  state,
  get,
  set,
} = await import("svelte/internal/client");

/** A clock that only the test moves. */
let now = 0,
  last = 0,
  jobs = new Map<number, { at: number; run: () => void }>();
beforeEach(() => {
  now = 0;
  jobs = new Map();
  const clock = globalThis as unknown as Record<string, () => unknown>;
  const replace = (name: string, by: unknown) =>
    spyOn(clock, name).mockImplementation(by as () => unknown);
  replace("setTimeout", (run: () => void, ms = 0) => {
    jobs.set(++last, { at: now + ms, run });
    return last;
  });
  replace("clearTimeout", (id: number) => void jobs.delete(id));
});
afterEach(() => void mock.restore());
function pass(ms: number) {
  now += ms;
  for (const [id, job] of [...jobs])
    if (job.at <= now) {
      jobs.delete(id);
      job.run();
    }
  flush();
}

const ME = "ana@example.com",
  BIA = "bia@example.com";
const peer = (email: string) =>
  ({ email, session: email, tracks: [] }) as unknown as CallPeer;
function stage(people: string[], more: object = {}) {
  const room = state({}),
    view = state({ phase: "in", speaking: [] as string[] });
  const put = (emails: string[], rest: object = more) => {
    set(room, {
      me: ME,
      book: { id: "sala" },
      callRecorded: true,
      call: emails.map(peer),
      ...rest,
    });
    flush();
  };
  put(people);
  let mark!: ReturnType<typeof createRecordingMark>;
  const stop = effectRoot(() => {
    mark = createRecordingMark(
      () => get(room) as Room,
      () =>
        ((get(room) as Room).call ?? []).filter(
          (one) => one.email !== recorderEmail("sala"),
        ),
      () => get(view) as CallView,
    );
  });
  flush();
  return {
    put,
    stop,
    mark: () => mark.mark,
    /** Another person speaks every 10 s. */
    talk(ms: number) {
      for (let done = 0; done < ms; done += 10_000) {
        pass(10_000);
        set(view, { phase: "in", speaking: [done % 20_000 ? ME : BIA] });
        flush();
      }
    },
  };
}

test("two people talk without a recorder: the warning at 45 s", () => {
  const here = stage([ME, BIA]);
  here.talk(40_000);
  expect(here.mark()).toBeNull();
  pass(5_000);
  expect(here.mark()).toBe("missing");
  here.talk(120_000);
  expect(here.mark()).toBe("missing");
  here.put([ME, BIA, recorderEmail("sala")]);
  expect(here.mark()).toBe("recording");
  here.stop();
});

test("the time alone does not count: the recorder is asked for with the second person", () => {
  const here = stage([ME]);
  here.talk(300_000);
  expect(here.mark()).toBeNull();
  here.put([ME, BIA]);
  expect(here.mark()).toBeNull();
  here.talk(40_000);
  expect(here.mark()).toBeNull();
  pass(5_000);
  expect(here.mark()).toBe("missing");
  here.stop();
});

test("a DM: the wait starts when both said yes", () => {
  const dm = (yes: string[]) => ({
    book: { id: "sala", dm: 1 },
    consent: { yes, no: [] },
  });
  const here = stage([ME, BIA], dm([ME]));
  here.talk(120_000);
  expect(here.mark()).toBe("waiting");
  here.put([ME, BIA], dm([ME, BIA]));
  expect(here.mark()).toBeNull();
  here.talk(50_000);
  expect(here.mark()).toBe("missing");
  here.stop();
});

/** Voice messages (web/features/voice, composer/drafts.ts sendVoice) without a browser: the recording's states, the
 *  waveform, the length written into a WebM, the drag of the held microphone, and the send with its failures. */
import { plugin } from "bun";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { compile } from "svelte/compiler";
import { get } from "svelte/store";
import type { RoomCommand } from "../shared/commands";
import { RoomCommandSchema } from "../shared/commands";
import { VOICE_MAX_MS, VOICE_WAVE } from "../shared/composition";
import { voiceWords } from "../shared/voiceWords";
import type { Room } from "../shared/room";
import {
  createComposerDrafts,
  type VoicePorts,
} from "../web/features/composer/drafts";
import { outboxMessage } from "../web/features/composer/outbox";
import {
  createFireCaptureFactory,
  type FireCapture,
} from "../web/features/composer/fireAudio";
import { holdDrag } from "../web/features/voice/hold";
import {
  createVoiceRecorder,
  type VoiceIssue,
  type VoiceView,
} from "../web/features/voice/recorder";
import { createLiveWave, liveBars } from "../web/features/voice/liveWave";
import { memoryVoices } from "../web/features/voice/store";
import {
  fitWave,
  LEVEL_MS,
  packWave,
  resample,
  voiceClock,
  voiceLevel,
} from "../web/features/voice/wave";
import { withDuration } from "../web/features/voice/webmDuration";

plugin({
  name: "svelte",
  setup(build) {
    build.onLoad({ filter: /\.svelte$/ }, async ({ path }) => ({
      contents: compile(await Bun.file(path).text(), {
        filename: path,
        generate: "server",
      }).js.code,
      loader: "ts",
    }));
    build.onResolve({ filter: /icons\.svg\?no-inline$/ }, () => ({
      path: "icons.svg",
      namespace: "sprite",
    }));
    build.onLoad({ filter: /.*/, namespace: "sprite" }, () => ({
      contents: 'export default "/icons.svg"',
      loader: "js",
    }));
  },
});

/** Time that moves only when the test says so. */
function fakeClock() {
  let now = 0,
    next = 0;
  const jobs = new Map<number, { at: number; run: () => void }>();
  return {
    now: () => now,
    clock: {
      now: () => now,
      schedule(run: () => void, ms: number) {
        jobs.set(++next, { at: now + ms, run });
        return next;
      },
      cancel: (id: unknown) => void jobs.delete(id as number),
    },
    async pass(ms: number) {
      const end = now + ms;
      for (;;) {
        await settle();
        const due = [...jobs].filter(([, job]) => job.at <= end);
        if (!due.length) break;
        const [id, job] = due.sort((a, b) => a[1].at - b[1].at)[0]!;
        jobs.delete(id);
        now = Math.max(now, job.at);
        job.run();
      }
      now = end;
      await settle();
    },
  };
}
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

function microphone(refuse?: string) {
  const state = { opened: 0, disposed: 0, released: 0 };
  let chunk = (_: Blob) => {},
    stopped = () => {},
    failed = () => {},
    level = (_: number) => {};
  const factory = Object.assign(
    async () => {
      if (refuse) throw new DOMException("no", refuse);
      state.opened++;
      return {
        type: "audio/mp4",
        start(a: typeof chunk, b: typeof stopped, c: typeof failed) {
          [chunk, stopped, failed] = [a, b, c];
        },
        async pause() {
          chunk(new Blob(["p"]));
        },
        resume() {},
        stop() {
          chunk(new Blob(["s"]));
          stopped();
        },
        observeLevel(give: typeof level) {
          level = give;
        },
        dispose: () => void state.disposed++,
      } as unknown as FireCapture;
    },
    { release: () => void state.released++ },
  );
  return {
    state,
    factory,
    level: (value: number) => level(value),
    unplug: () => stopped(),
    chunk: () => chunk(new Blob(["c"])),
    break: () => failed(),
  };
}
function recording(refuse?: string) {
  const time = fakeClock(),
    mic = microphone(refuse),
    issues: VoiceIssue[] = [];
  let view: VoiceView | undefined;
  const recorder = createVoiceRecorder({
    capture: mic.factory,
    clock: time.clock,
    now: time.now,
    view: (next) => (view = next),
    issue: (issue) => issues.push(issue),
  });
  return { time, mic, issues, recorder, view: () => view };
}

test("records, pauses, goes on and gives one file with the time of the voice only", async () => {
  const { time, mic, recorder, view } = recording();
  await recorder.start();
  expect(view()?.phase).toBe("recording");
  mic.level(0.1);
  await time.pass(2000);
  await recorder.pause();
  expect(view()).toMatchObject({ phase: "paused", resumable: true });
  await time.pass(10_000);
  mic.level(0.1); // Paused: not part of the wave.
  expect(recorder.ms()).toBe(2000);
  expect(await recorder.preview()!.text()).toBe("p");
  recorder.resume();
  await time.pass(1500);
  const result = await recorder.finish();
  expect(result?.ms).toBe(3500);
  expect(await result!.blob.text()).toBe("ps");
  expect(result?.levels).toHaveLength(1);
  expect(view()?.phase).toBe("idle");
  expect(mic.state.disposed).toBe(1);
});
test("the limit pauses the recording and keeps it", async () => {
  const { time, issues, recorder, view, mic } = recording();
  await recorder.start();
  await time.pass(VOICE_MAX_MS + 5000);
  expect(issues).toEqual(["limit"]);
  expect(view()).toMatchObject({ phase: "paused", resumable: false });
  expect(mic.state.disposed).toBe(1);
  expect((await recorder.finish())?.ms).toBe(VOICE_MAX_MS);
});
test("a microphone that goes away leaves what it recorded", async () => {
  const { time, mic, recorder, view } = recording();
  await recorder.start();
  mic.chunk();
  await time.pass(3000);
  mic.unplug();
  expect(view()).toMatchObject({ phase: "paused", resumable: false });
  expect((await recorder.finish())?.ms).toBe(3000);
});
test.each([
  ["NotAllowedError", "denied"],
  ["NotFoundError", "no-mic"],
  ["NotReadableError", "failed"],
] as const)("%s says %s and records nothing", async (name, issue) => {
  const { issues, recorder, view } = recording(name);
  await recorder.start();
  expect(issues).toEqual([issue]);
  expect(view()?.phase).toBe("idle");
});
test("a cancel while the microphone opens turns it off", async () => {
  const { mic, recorder, view } = recording();
  const opening = recorder.start(true);
  recorder.cancel();
  await opening;
  expect(view()?.phase).toBe("idle");
  expect(mic.state.disposed).toBe(1);
});
test("a recording left in a thread comes back paused", async () => {
  const { recorder, view } = recording();
  recorder.restore({ blob: new Blob(["x"]), ms: 4000, levels: [0.5] });
  expect(view()).toMatchObject({ phase: "paused", resumable: false });
  const back = await recorder.finish();
  expect(back?.ms).toBe(4000);
  expect(await back!.blob.text()).toBe("x");
});

test("the drag of the held microphone", () => {
  expect(holdDrag(-60, -10)).toEqual({ x: -60, y: 0, end: null });
  expect(holdDrag(-111, 0).end).toBe("cancel");
  expect(holdDrag(-20, -71).end).toBe("lock");
  expect(holdDrag(200, 200)).toEqual({ x: 0, y: 0, end: null });
});
test("the waveform", () => {
  expect(voiceLevel(0)).toBe(voiceLevel(0.001));
  expect(voiceLevel(0.5)).toBe(1);
  expect(resample([], 3)).toHaveLength(3);
  expect(resample([0, 1], 4)).toEqual([0, 0, 1, 1]);
  const wave = packWave(Array.from({ length: 3000 }, () => 0.5));
  expect(wave).toEqual(Array.from({ length: VOICE_WAVE }, () => 50));
  expect(voiceClock(102_400)).toBe("1:42");
});

/** The real recorder and the real meter, over a clock and a microphone of the test. The meter's timer starts `late` ms
 *  after the recording, as when an AudioContext wakes up. */
function metered(late: number, rms: (from: number, to: number) => number) {
  const time = fakeClock();
  let timers = 0;
  const factory = createFireCaptureFactory({
    stream: async () => ({ getTracks: () => [{ stop() {} }] }),
    recorder: () => ({
      type: "audio/mp4",
      start: (chunk: (data: Blob) => void) => chunk(new Blob(["c"])),
      pause: async () => {},
      resume() {},
      stop() {},
      dispose() {},
    }),
    levels: () => ({
      resume: () =>
        new Promise<boolean>((resolve) =>
          time.clock.schedule(() => resolve(true), late),
        ),
      sample: (ms) => rms(time.now() - ms, time.now()),
      close: async () => {},
    }),
    interval(run, ms) {
      timers++;
      const timer = { job: 0 },
        next = () => {
          timer.job = time.clock.schedule(() => {
            next();
            run();
          }, ms);
        };
      next();
      return timer;
    },
    clearInterval(timer) {
      timers--;
      time.clock.cancel(timer.job);
    },
  });
  const recorder = createVoiceRecorder({
    capture: factory,
    clock: time.clock,
    now: time.now,
    view() {},
    issue() {},
  });
  return { time, recorder, timers: () => timers };
}
const WIDTH = 300;
test.each([0, 13, 37, 80])(
  "a sound's bar only goes left, with a meter %i ms late and after a pause",
  async (late) => {
    // One clap in the middle of a level, before and after the pause.
    let clap = 430;
    const { time, recorder, timers } = metered(late, (from, to) =>
      to > clap && from < clap + 30 ? 0.3 : 0.0005,
    );
    /** Where the clap's bar is at each frame, from its second frame as the tallest until 2 seconds later. */
    async function follow() {
      const path: { ms: number; x: number }[] = [];
      for (let frame = 0; frame < 150; frame++) {
        // A page that is late now and then.
        await time.pass(frame % 40 === 39 ? 50 : 1000 / 60);
        if (time.now() < clap + 120) {
          recorder.hear();
          continue;
        }
        recorder.hear();
        let tallest = { x: 0, level: 0 };
        liveBars(
          recorder.wave(),
          recorder.ms(),
          WIDTH,
          false,
          (x, level = 0) => {
            if (level > tallest.level) tallest = { x, level };
          },
        );
        expect(tallest.level).toBeGreaterThan(0.4);
        path.push({ ms: recorder.ms(), x: tallest.x });
      }
      expect(path.length).toBeGreaterThan(100);
      for (const [index, { ms, x }] of path.entries()) {
        const last = path[index - 1];
        // 5 px each 100 ms, whatever the meter's timer does.
        if (last) expect(last.x - x).toBeCloseTo((ms - last.ms) / 20, 5);
      }
    }
    await recorder.start();
    await follow();
    expect(timers()).toBe(1);
    await time.pass(33);
    await recorder.pause();
    const paused = recorder.ms(),
      before = recorder.levels().length;
    expect(timers()).toBe(0);
    await time.pass(777);
    recorder.hear();
    expect(recorder.levels()).toHaveLength(before);
    recorder.resume();
    // The next clap: in the middle of a level of the recorded time.
    clap = time.now() + (Math.ceil(paused / 100) * 100 + 430 - paused);
    await follow();
    expect(timers()).toBe(1);
    expect(recorder.levels()).toHaveLength(
      Math.floor(recorder.ms() / LEVEL_MS) + 1,
    );
    const ms = recorder.ms(),
      finished = recorder.finish();
    await time.pass(3000);
    const result = await finished;
    expect(timers()).toBe(0);
    expect(result!.levels.length).toBe(Math.floor(ms / LEVEL_MS) + 1);
    expect(packWave(result!.levels).length).toBeLessThanOrEqual(VOICE_WAVE);
  },
);
test("the levels come from the meter's timer when nothing draws", async () => {
  const { time, recorder } = metered(20, () => 0.1);
  await recorder.start();
  await time.pass(3000);
  expect(recorder.levels().length).toBeGreaterThanOrEqual(29);
  expect(Math.max(...recorder.levels())).toBeGreaterThan(0.6);
});
test("the newest bar follows the voice, up fast and down slowly", () => {
  const wave = createLiveWave();
  for (let ms = 0; ms < 1000; ms += 16) wave.hear(0.0005, ms);
  expect(wave.voice()).toBeCloseTo(0.05, 2);
  wave.hear(0.3, 1016);
  wave.hear(0.3, 1032);
  wave.hear(0.3, 1048);
  expect(wave.shown.at(-1)!).toBeGreaterThan(0.5);
  wave.hear(0.0005, 1064);
  expect(wave.voice()).toBeGreaterThan(0.6);
  for (let ms = 1080; ms < 2000; ms += 16) wave.hear(0.0005, ms);
  expect(wave.voice()).toBeLessThan(0.07);
  // A closed bar goes to the level that is saved.
  expect(wave.shown[10]!).toBeCloseTo(wave.levels[10]!, 1);
});
test("reduced motion moves a whole bar at a time", () => {
  const at = (ms: number) => {
    const xs: number[] = [];
    liveBars({ shown: [] }, ms, 100, true, (x) => xs.push(x));
    return xs;
  };
  expect(at(120)).toEqual(at(180));
  expect(at(120)[0]).toBe(97);
});

const spread = (bars: number[]) => {
  const mean = bars.reduce((sum, bar) => sum + bar, 0) / bars.length;
  return Math.sqrt(
    bars.reduce((sum, bar) => sum + (bar - mean) ** 2, 0) / bars.length,
  );
};
test("a message's wave fills its own height", () => {
  // Silence, and a message with no levels, are dots.
  expect(fitWave([], 5)).toEqual([0, 0, 0, 0, 0]);
  expect(fitWave([0.05, 0.05, 0.05], 5)).toEqual([0, 0, 0, 0, 0]);
  // Quiet speech is as tall as loud speech.
  const speech = Array.from(
    { length: 64 },
    (_, i) => 0.05 + 0.25 * Math.abs(Math.sin(i * 1.7)),
  );
  const quiet = fitWave(speech, 45),
    loud = fitWave(
      speech.map((level) => level * 3),
      45,
    );
  expect(Math.max(...quiet)).toBe(1);
  expect(Math.max(...loud)).toBe(1);
  // One even voice is not blown up into noise.
  expect(
    spread(
      fitWave(
        Array.from({ length: 64 }, (_, i) => 0.6 + (i % 2) * 0.01),
        45,
      ),
    ),
  ).toBeLessThan(0.1);
});
test("a long message is not a block, and a short one has no steps", () => {
  // 64 levels of a 4:37 message are means of 43 levels each: they are almost the same.
  const long = Array.from(
      { length: 64 },
      (_, i) => (72 + Math.round(4 * Math.sin(i * 2.3))) / 100,
    ),
    before = resample(long, 45),
    now = fitWave(long, 45);
  expect(spread(before)).toBeLessThan(0.04);
  expect(spread(now)).toBeGreaterThan(0.12);
  const short = Array.from(
      { length: 20 },
      (_, i) => 0.1 + 0.8 * Math.abs(Math.sin(i)),
    ),
    same = (bars: number[]) =>
      bars.filter((bar, i) => i && bar === bars[i - 1]).length;
  expect(same(resample(short, 45))).toBeGreaterThan(20);
  expect(same(fitWave(short, 45))).toBeLessThan(5);
  for (const count of [1, 8, 45, 64, 65, 200])
    for (const levels of [[0.5], short, long]) {
      const bars = fitWave(levels, count);
      expect(bars).toHaveLength(count);
      expect(bars.every((bar) => bar >= 0 && bar <= 1)).toBe(true);
    }
});

// The player stops its frames when it goes, on the server too.
const noFrames = !("cancelAnimationFrame" in globalThis);
beforeAll(() => {
  if (noFrames) globalThis.cancelAnimationFrame = () => {};
});
afterAll(() => {
  if (noFrames) Reflect.deleteProperty(globalThis, "cancelAnimationFrame");
});
/** The real component, as the server would write it. */
async function messageHtml(props: Record<string, unknown>) {
  const { render } = await import("svelte/server"),
    { createRawSnippet } = await import("svelte"),
    { default: VoiceMessage } =
      await import("../web/features/voice/VoiceMessage.svelte");
  const { text, ...rest } = props;
  return render(VoiceMessage as never, {
    props: {
      file: { id: "f1" },
      voice: { ms: 10_000, wave: [5, 60, 80, 20] },
      roomId: "r1",
      who: "Marina",
      mine: false,
      vb: { t: (key: string) => key, locale: "pt-BR" },
      text: text ?? "",
      ...(text
        ? {
            transcript: createRawSnippet(() => ({
              render: () => `<p data-rich-content>${text}</p>`,
            })),
          }
        : {}),
      ...rest,
    } as never,
  }).body;
}
// The first import compiles the component and its parts, which is most of a test's 5 s on a busy machine.
beforeAll(() => import("../web/features/voice/VoiceMessage.svelte"), 60_000);
test("the transcript is in the message's card, in each of its states", async () => {
  const card = /data-voice-message[\s\S]*data-voice-transcript/;
  const said = await messageHtml({ text: "oi, tudo bem?" });
  expect(said).toMatch(card);
  expect(said).toContain("oi, tudo bem?");
  expect(said).toContain("Não ouvida");
  expect(said).not.toContain("Sem transcrição.");
  // Before play: the length, and no dot on the wave.
  expect(said).toContain("0:10");
  expect(said).not.toContain("data-voice-total");
  expect(said).not.toContain("data-voice-head");
  const waits = await messageHtml({
    mine: true,
    clientId: "c1",
    transcribing: true,
  });
  expect(waits).toMatch(card);
  expect(waits).toContain("Transcrevendo…");
  expect(waits).not.toContain("Não ouvida");
  expect(await messageHtml({})).toContain("Sem transcrição.");
  // Not sent, or its text is in the editor: there is nothing to say under the player.
  for (const props of [{ mine: true, clientId: "c1" }, { editing: true }])
    expect(await messageHtml(props)).not.toContain("data-voice-transcript");
});

test("the length goes into a WebM that has none, and nothing else changes", () => {
  const info = [0x15, 0x49, 0xa9, 0x66, 0x87, 0x2a, 0xd7, 0xb1, 0x83, 0x0f],
    // TimestampScale 1 000 000, then a cluster.
    rest = [0x42, 0x40, 0x1f, 0x43, 0xb6, 0x75, 0xff, 1, 2, 3];
  const bytes = new Uint8Array([
    ...[0x1a, 0x45, 0xdf, 0xa3, 0x80],
    ...[0x18, 0x53, 0x80, 0x67, 0x01, 255, 255, 255, 255, 255, 255, 255],
    ...info,
    ...rest,
  ]);
  const out = withDuration(bytes, 4200);
  const at = out.findIndex((v, i) => v === 0x44 && out[i + 1] === 0x89);
  expect(new DataView(out.buffer).getFloat64(at + 3)).toBe(4200);
  expect([...out.slice(-7)]).toEqual(rest.slice(-7));
  expect(withDuration(out, 1)).toBe(out);
  const other = new Uint8Array([1, 2, 3]);
  expect(withDuration(other, 1)).toBe(other);
});

const ME = "me@example.test";
const room = {
  id: "r1",
  me: ME,
  members: [ME],
  messages: [],
  origins: [],
  epics: [],
  files: [],
  book: { title: "Sala" },
} as unknown as Room;
function sending(
  over: {
    transcribe?: VoicePorts["transcribe"];
    away?: VoicePorts["away"];
  } = {},
) {
  const time = fakeClock(),
    store = memoryVoices(),
    commands: RoomCommand[] = [];
  let uploads = 0,
    transcripts = 0,
    upload: () => Promise<unknown> = async () => ({});
  const drafts = createComposerDrafts(
    time.clock,
    undefined,
    undefined,
    undefined,
    {
      store,
      transcribe: (...args) => {
        transcripts++;
        return over.transcribe
          ? over.transcribe(...args)
          : Promise.resolve({ text: " oi, tudo bem? ", words: [10, 30, 25] });
      },
      away: over.away,
    },
  );
  const entry = drafts.entry({ account: ME, roomId: "r1", thread: "main" });
  const file = (input: { name: string; type: string; body: File }) => ({
    id: `f${uploads}`,
    name: input.name,
    type: input.type,
    size: input.body.size,
    author: ME,
    ts: 1,
  });
  entry.sync(
    room,
    async (command) => {
      commands.push(command);
      return { ok: true };
    },
    async (input) => {
      uploads++;
      await upload();
      return file(input);
    },
    true,
  );
  const send = (back?: () => void) =>
    entry.sendVoice(
      {
        blob: new Blob(["sound"], { type: "audio/mp4;codecs=mp4a.40.2" }),
        ms: 4000,
        levels: [0.2, 0.8],
      },
      { name: "voz-1.m4a", textName: "voz-1.md", lang: "pt", back },
    );
  return {
    time,
    store,
    commands,
    entry,
    send,
    file,
    uploads: () => uploads,
    transcripts: () => transcripts,
    failUpload: (error?: string) =>
      (upload = async () => {
        if (error) throw new Error(error);
      }),
  };
}

test("a voice message is one msg: the sound, its levels, and the transcript as its text", async () => {
  const s = sending();
  s.entry.edit("typed, not sent");
  expect(s.send()).toBe(true);
  const [item] = get(s.entry.outbox);
  expect(outboxMessage(item!, ME, 0)).toMatchObject({
    text: "",
    files: [{ type: "audio/mp4", voice: { ms: 4000, wave: [20, 80] } }],
    outgoing: { status: "sending", transcribing: true },
  });
  await s.time.pass(10);
  expect(s.commands).toHaveLength(1);
  expect(RoomCommandSchema.parse(s.commands[0])).toMatchObject({
    t: "msg",
    text: "oi, tudo bem?",
    files: ["f1"],
    voice: { file: "f1", ms: 4000, wave: [20, 80], words: [10, 30, 25] },
  });
  expect(get(s.entry.state).text).toBe("typed, not sent");
  // The room has it: the sound kept on the device goes.
  s.entry.sync(
    {
      ...room,
      messages: [{ id: 9, author: ME, client_id: item!.clientId }],
    } as unknown as Room,
    async () => ({ ok: true }),
    async () => {
      throw new Error("no");
    },
    true,
  );
  expect(get(s.entry.outbox)).toEqual([]);
  expect(await s.store.read(item!.clientId)).toBeUndefined();
});
test("no transcript: the sound goes all the same", async () => {
  const s = sending({ transcribe: () => Promise.reject(new Error("down")) });
  s.send();
  await s.time.pass(3000);
  expect(s.transcripts()).toBe(2);
  expect(s.commands[0]).toMatchObject({ text: "", files: ["f1"] });
});
test("a transcript that never comes does not hold the message", async () => {
  const s = sending({ transcribe: () => new Promise(() => {}) });
  s.send();
  await s.time.pass(15_000);
  expect(s.commands).toHaveLength(0);
  await s.time.pass(10_000);
  expect(s.commands).toHaveLength(1);
});
test("a failed upload keeps the sound, and the retry asks for no second transcript", async () => {
  const s = sending();
  s.failUpload("Failed to fetch");
  s.send();
  await s.time.pass(10);
  const [item] = get(s.entry.outbox);
  expect(item).toMatchObject({ status: "failed", error: "offline" });
  expect(await s.store.read(item!.clientId)).toBeDefined();
  s.failUpload();
  s.entry.retry(item!.clientId);
  await s.time.pass(10);
  expect(s.transcripts()).toBe(1);
  expect(s.uploads()).toBe(2);
  expect(s.commands).toHaveLength(1);
});
test("an upload retry waits for the transcript already in progress", async () => {
  let finishTranscript!: (said: { text: string }) => void;
  const pending = new Promise<{ text: string }>((resolve) => {
    finishTranscript = resolve;
  });
  const s = sending({ transcribe: () => pending });
  s.failUpload("Failed to fetch");
  s.send();
  await s.time.pass(10);
  const [item] = get(s.entry.outbox);
  expect(item).toMatchObject({ status: "failed", error: "offline" });

  s.failUpload();
  s.entry.retry(item!.clientId);
  await s.time.pass(10);
  expect(s.uploads()).toBe(2);
  expect(s.transcripts()).toBe(1);
  expect(s.commands).toHaveLength(0);

  finishTranscript({ text: "the original transcript" });
  await s.time.pass(10);
  expect(s.commands).toHaveLength(1);
  expect(s.commands[0]).toMatchObject({
    client_id: item!.clientId,
    files: ["f2"],
    text: "the original transcript",
  });
});
test("it goes to the thread that you left", async () => {
  const sent: RoomCommand[] = [];
  const s = sending({
    away: () => ({
      request: async (command) => {
        sent.push(command);
        return { ok: true };
      },
      upload: async (input) => s.file(input),
    }),
  });
  s.failUpload("cancelled");
  s.send();
  await s.time.pass(10);
  expect(get(s.entry.outbox)[0]).toMatchObject({ status: "sending" });
  expect([...s.commands, ...sent]).toHaveLength(1);
});
test("it goes when you leave the thread before its file is closed", async () => {
  const s = sending(),
    leave = s.entry.attachFocus(() => {});
  leave();
  expect(s.send()).toBe(true);
  await s.time.pass(10);
  expect(s.commands).toHaveLength(1);
  expect(s.commands[0]).toMatchObject({ t: "msg", text: "oi, tudo bem?" });
});
test("it goes when you leave while its sound goes up", async () => {
  const sent: RoomCommand[] = [];
  let abort = () => {};
  const s = sending({
    away: () => ({
      request: async (command) => {
        sent.push(command);
        return { ok: true };
      },
      upload: async (input) => s.file(input),
    }),
  });
  s.entry.sync(
    room,
    async () => ({ ok: false, error: "offline" }),
    () =>
      new Promise((_, reject) => {
        abort = () => reject(new DOMException("The user aborted a request."));
      }),
    true,
  );
  const leave = s.entry.attachFocus(() => {});
  s.send();
  await s.time.pass(10);
  leave();
  abort();
  await s.time.pass(120_000);
  expect(sent).toHaveLength(1);
  expect(get(s.entry.outbox)[0]).toMatchObject({ status: "sending" });
});
test("in a composer with no chat, a failed voice message comes back to the box", async () => {
  const s = sending();
  s.failUpload("timeout");
  let back = 0;
  s.send(() => back++);
  await s.time.pass(10);
  expect(back).toBe(1);
  expect(get(s.entry.outbox)).toEqual([]);
  expect(get(s.entry.keptVoice)).toMatchObject({ ms: 4000 });
});
test("a transcript over the limit goes whole as a file", async () => {
  const s = sending({
    transcribe: async () => ({
      text: "palavra ".repeat(700),
      words: Array(700).fill(40),
    }),
  });
  s.send();
  await s.time.pass(10);
  const [command] = s.commands;
  if (command?.t !== "msg") throw new Error("no message");
  expect(command.files).toEqual(["f1", "f2"]);
  expect(command.text!.length).toBeLessThanOrEqual(4000);
  expect(command.text!.endsWith("…")).toBe(true);
  // The times of the words that are in the message, not of the whole transcript.
  expect(command.voice!.words).toHaveLength(voiceWords(command.text!).length);
});

test("a tap on a word before the file is known plays from that word", async () => {
  const { createPlayback } =
      await import("../web/features/voice/playback.svelte"),
    page = globalThis as unknown as Record<string, unknown>,
    before = [page.requestAnimationFrame, page.cancelAnimationFrame];
  let frame: (() => void) | undefined;
  page.requestAnimationFrame = (run: () => void) => ((frame = run), 1);
  page.cancelAnimationFrame = () => (frame = undefined);
  try {
    const playback = createPlayback(
        () => ({ source: () => "/sound", ms: 9000 }) as never,
      ),
      audio = {
        paused: true,
        seeking: false,
        readyState: 0,
        currentTime: 0,
        pause() {},
        async play() {
          audio.paused = false;
        },
      };
    playback.element(audio as unknown as HTMLAudioElement);
    playback.playFrom(5830);
    playback.onplay();
    // The browser changes `readyState` first, and a frame can come before its event.
    audio.readyState = 1;
    frame?.();
    playback.onmetadata();
    expect(audio.currentTime).toBe(5.83);
    audio.currentTime = 6;
    frame?.();
    expect(playback.pos).toBe(6000);
    // A word with a time after the end of the sound.
    playback.playFrom(9000);
    expect([audio.currentTime, playback.pos]).toEqual([6, 6000]);
    audio.paused = true;
    playback.playFrom(9500);
    expect([audio.paused, audio.currentTime]).toEqual([true, 6]);
  } finally {
    [page.requestAnimationFrame, page.cancelAnimationFrame] = before;
  }
});

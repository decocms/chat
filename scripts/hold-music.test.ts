import { describe, expect, test } from "bun:test";
import { get, writable } from "svelte/store";
import {
  readRecords,
  resetRecords,
  scriptsFrom,
  songsFrom,
  songsFromPlays,
  titleFrom,
} from "../src/records";
import {
  FADE_OUT_MS,
  HOLD_DELAY_MS,
  HOLD_VOLUME,
  createHoldMusic,
  nextSong,
  songAudio,
} from "../web/features/call/holdMusic";
import type { LiveCall } from "../web/features/call/hub";
import type { CallSession, CallView } from "../web/features/call/session";
import type { RecordSong } from "../shared/schemas";

// The shape of deco.records' own script (decocms.com/records, deco-vendor-*.js), minified.
const SCRIPT =
  'x=1,WP=[{slug:"vai-com-deus-admin",id:"999c",title:"Vai com Deus, Admin",artist:"lnjaine",style:"Funeral soul",duration:268.76,created:"2026-10-21",hue:24,sat:58,lyrics:`[00:00.00]`,karaoke:!0},' +
  '{slug:"amor-de-que-e-token",id:"b1",title:"Amor de quê? \\"É\\" Token!",artist:"lnjaine",style:"Pop",duration:201.6,created:"2026-10-22",hue:352,sat:40},' +
  '{slug:"vai-com-deus-admin",id:"dup",title:"again",artist:"x",style:"y",duration:1,created:"z",hue:1},' +
  '{slug:"Bad Slug",id:"c",title:"No",artist:"x",style:"y",duration:1,created:"z",hue:1}];';

describe("records (the Worker reads deco.records' songs)", () => {
  test("the songs in the site's script: title, artist, duration, color; each slug once, only clean slugs", () => {
    expect(songsFrom(SCRIPT)).toEqual([
      {
        slug: "vai-com-deus-admin",
        title: "Vai com Deus, Admin",
        artist: "lnjaine",
        duration: 268.76,
        hue: 24,
      },
      {
        slug: "amor-de-que-e-token",
        title: 'Amor de quê? "É" Token!',
        artist: "lnjaine",
        duration: 201.6,
        hue: 352,
      },
    ]);
    expect(songsFrom("nothing here")).toEqual([]);
  });
  test("the page's scripts, the site's own first; modulepreload links count", () => {
    const html =
      '<script src="/assets/main-1.js"></script><link rel="modulepreload" href="/assets/deco-vendor-2.js"><script src="https://evil.example/x.js"></script>';
    expect(scriptsFrom(html)).toEqual([
      "/assets/deco-vendor-2.js",
      "/assets/main-1.js",
    ]);
  });
  test("the play counts as a fallback: a title from the slug", () => {
    expect(titleFrom("a-culpa-e-da-vtex")).toBe("A culpa e da vtex");
    expect(
      songsFromPlays({ plays: { "a-conta-chegou": 3, "../x": 1 } }).map(
        (s) => s.slug,
      ),
    ).toEqual(["a-conta-chegou"]);
    expect(songsFromPlays(null)).toEqual([]);
  });
  test("readRecords: page → script; the plays when the script has no list; empty when the site is down", async () => {
    resetRecords();
    const asked: string[] = [];
    const site =
      (script: string, playsOk = true) =>
      async (url: string) => {
        asked.push(url);
        if (url.endsWith("/records"))
          return new Response(
            '<script src="/assets/deco-vendor-9.js"></script>',
          );
        if (url.endsWith("/assets/deco-vendor-9.js"))
          return new Response(script);
        if (url.endsWith("/api/records/plays") && playsOk)
          return Response.json({ plays: { "backlog-zerado": 1 } });
        return new Response("", { status: 404 });
      };
    expect((await readRecords(site(SCRIPT), 1)).map((s) => s.slug)).toEqual([
      "vai-com-deus-admin",
      "amor-de-que-e-token",
    ]);
    expect(asked).toEqual([
      "https://www.decocms.com/records",
      "https://www.decocms.com/assets/deco-vendor-9.js",
    ]);
    // The isolate's copy for an hour.
    expect((await readRecords(site(""), 2)).length).toBe(2);
    resetRecords();
    expect((await readRecords(site("changed"), 3)).map((s) => s.slug)).toEqual([
      "backlog-zerado",
    ]);
    resetRecords();
    expect(await readRecords(site("changed", false), 4)).toEqual([]);
    resetRecords();
    expect(
      await readRecords(async () => Promise.reject(new Error("down")), 5),
    ).toEqual([]);
  });
});

const SONGS: RecordSong[] = [
  { slug: "a", title: "A", artist: "x", duration: 100, hue: 1 },
  { slug: "b", title: "B", artist: "x", duration: 100, hue: 2 },
  { slug: "c", title: "C", artist: "x", duration: 100, hue: 3 },
];

function harness(options: { blocked?: boolean; stored?: string } = {}) {
  let now = 0;
  const queue: { at: number; fn: () => void; id: number }[] = [];
  let ids = 0;
  const timers = {
    set: (fn: () => void, ms: number) => {
      queue.push({ at: now + ms, fn, id: ++ids });
      return ids;
    },
    clear: (id: unknown) => {
      const i = queue.findIndex((item) => item.id === id);
      if (i >= 0) queue.splice(i, 1);
    },
  };
  async function advance(ms: number) {
    const end = now + ms;
    for (;;) {
      queue.sort((a, b) => a.at - b.at);
      const item = queue[0];
      if (!item || item.at > end) break;
      queue.shift();
      now = item.at;
      item.fn();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    }
    now = end;
    await Promise.resolve();
    await Promise.resolve();
  }
  const listeners: Record<string, () => void> = {};
  const audio = {
    src: "",
    volume: 1,
    ended: false,
    paused: true,
    plays: 0,
    play() {
      audio.plays++;
      if (options.blocked) return Promise.reject(new Error("NotAllowedError"));
      audio.paused = false;
      return Promise.resolve();
    },
    pause() {
      audio.paused = true;
    },
    addEventListener(name: string, fn: () => void) {
      listeners[name] = fn;
    },
  };
  const view = writable<CallView>({ phase: "idle", others: 0 } as CallView);
  const session = {
    state: { subscribe: view.subscribe },
    devices: writable({
      inputs: [],
      outputs: [],
      mic: "system",
      speaker: "system",
      output: false,
    }),
  } as unknown as CallSession;
  const live = writable<LiveCall | null>(null);
  const data = new Map<string, string>(
    options.stored ? [["call:hold-music", options.stored]] : [],
  );
  let loads = 0;
  const music = createHoldMusic({
    live,
    load: async () => {
      loads++;
      return SONGS;
    },
    audio: () => audio as unknown as HTMLAudioElement,
    timers,
    random: () => 0,
    storage: {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
    },
  });
  const join = (others = 0) => {
    live.set({ room: "r", title: "", session });
    view.set({ phase: "in", others } as CallView);
  };
  return {
    music,
    audio,
    view,
    live,
    data,
    advance,
    join,
    listeners,
    loads: () => loads,
  };
}

describe("hold music (alone in a call)", () => {
  test("alone for a while: a song of deco.records starts quiet and fades in", async () => {
    const h = harness();
    h.join(0);
    expect(get(h.music.state)).toMatchObject({ waiting: true, playing: false });
    await h.advance(HOLD_DELAY_MS - 1);
    expect(h.audio.plays).toBe(0);
    await h.advance(1);
    expect(h.audio.src).toBe(songAudio(SONGS[0]!));
    expect(get(h.music.state)).toMatchObject({
      playing: true,
      waiting: false,
      song: SONGS[0],
    });
    await h.advance(3_000);
    expect(h.audio.volume).toBeCloseTo(HOLD_VOLUME);
  });
  test("someone comes in: it fades out and stops; alone again, the same song resumes after the wait", async () => {
    const h = harness();
    h.join(0);
    await h.advance(HOLD_DELAY_MS + 3_000);
    h.view.set({ phase: "in", others: 1 } as CallView);
    expect(get(h.music.state).playing).toBe(false);
    await h.advance(FADE_OUT_MS + 100);
    expect(h.audio.paused).toBe(true);
    expect(h.audio.volume).toBe(0);
    h.view.set({ phase: "in", others: 0 } as CallView);
    await h.advance(HOLD_DELAY_MS + 10);
    expect(h.audio.src).toBe(songAudio(SONGS[0]!));
    expect(get(h.music.state)).toMatchObject({ playing: true, song: SONGS[0] });
    expect(h.loads()).toBe(1);
  });
  test("with company from the start, nothing plays", async () => {
    const h = harness();
    h.join(2);
    await h.advance(HOLD_DELAY_MS * 3);
    expect(h.audio.plays).toBe(0);
    expect(get(h.music.state).waiting).toBe(false);
  });
  test("a song ends: another one, never the same twice in a row; Próxima skips", async () => {
    const h = harness();
    h.join(0);
    await h.advance(HOLD_DELAY_MS);
    h.listeners.ended?.();
    await h.advance(10);
    expect(get(h.music.state).song?.slug).toBe("b");
    h.music.skip();
    await h.advance(10);
    expect(get(h.music.state).song?.slug).toBe("a");
    expect(nextSong(SONGS, "a", () => 0.99)?.slug).toBe("c");
    expect(nextSong([SONGS[0]!], "a", () => 0)?.slug).toBe("a");
  });
  test("off: stops at once, stays off on this device, and nothing plays in the next call", async () => {
    const h = harness();
    h.join(0);
    await h.advance(HOLD_DELAY_MS);
    h.music.toggle();
    expect(get(h.music.state)).toMatchObject({ off: true, playing: false });
    expect(h.data.get("call:hold-music")).toBe("off");
    const next = harness({ stored: "off" });
    next.join(0);
    await next.advance(HOLD_DELAY_MS * 2);
    expect(next.audio.plays).toBe(0);
    // On again while alone: it plays without a second wait.
    next.music.toggle();
    await next.advance(10);
    expect(get(next.music.state).playing).toBe(true);
  });
  test("leaving the call: silence, and the next call starts fresh", async () => {
    const h = harness();
    h.join(0);
    await h.advance(HOLD_DELAY_MS);
    h.live.set(null);
    expect(h.audio.paused).toBe(true);
    expect(h.audio.src).toBe("");
    expect(get(h.music.state)).toMatchObject({
      song: null,
      playing: false,
      waiting: false,
    });
  });
  test("the browser blocks the sound: the card offers play (song kept, not playing, not waiting)", async () => {
    const h = harness({ blocked: true });
    h.join(0);
    await h.advance(HOLD_DELAY_MS);
    expect(get(h.music.state)).toMatchObject({
      song: SONGS[0],
      playing: false,
      waiting: false,
    });
  });
  test("hanging up before the wait ends: nothing starts", async () => {
    const h = harness();
    h.join(0);
    await h.advance(HOLD_DELAY_MS / 2);
    h.view.set({ phase: "idle", others: 0 } as CallView);
    await h.advance(HOLD_DELAY_MS);
    expect(h.audio.plays).toBe(0);
  });
});

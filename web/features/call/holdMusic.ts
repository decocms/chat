// Hold music: alone in a call for a little while, I hear a song of deco.records (decocms.com/records), like Slack's
// huddle music; it fades out the moment someone else comes in, and comes back where it stopped if I am alone again.
// It plays on this tab only, never into the call. It belongs to the app's call (hub.ts), so it goes on while I read
// another room. "Desligar a música" stays off on this device.
import type { RecordSong } from "../../../shared/schemas";
import { createCell, type Reading } from "../../lib/cell.svelte";
import { client } from "../../lib/client/api";
import { SYSTEM_DEVICE } from "./devices";
import { callHub, type CallHub, type LiveCall } from "./hub";
import type { CallView } from "./session";

/** Alone this long before the first song starts. */
const HOLD_DELAY_MS = 10_000;
/** Quiet: the music is company, not a party. */
const HOLD_VOLUME = 0.3;
const FADE_IN_MS = 2_000;
const FADE_OUT_MS = 500;
const FADE_STEP_MS = 50;
const OFF_KEY = "call:hold-music";
const RECORDS_ORIGIN = "https://www.decocms.com";
const songAudio = (song: RecordSong) =>
  `${RECORDS_ORIGIN}/music/${song.slug}.mp3`;
export const songCover = (song: RecordSong) =>
  `${RECORDS_ORIGIN}/music/${song.slug}.jpg`;
export const songLink = (song: RecordSong) =>
  `${RECORDS_ORIGIN}/records?s=${encodeURIComponent(song.slug)}`;

export type HoldMusicView = {
  /** The song of the moment (kept while someone else is in, so it resumes). */
  song: RecordSong | null;
  playing: boolean;
  /** Alone in the call, the song is about to start. */
  waiting: boolean;
  /** Turned off on this device. */
  off: boolean;
};
type AudioLike = Pick<
  HTMLAudioElement,
  "src" | "volume" | "ended" | "play" | "pause" | "addEventListener"
> & {
  setSinkId?: (id: string) => Promise<void>;
};
type Timers = {
  set: (fn: () => void, ms: number) => unknown;
  clear: (id: unknown) => void;
};
type HoldMusicOptions = {
  hub: Pick<CallHub, "live" | "moved">;
  load: () => Promise<RecordSong[]>;
  audio?: () => AudioLike;
  timers?: Timers;
  random?: () => number;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
};

function storedOff(storage: HoldMusicOptions["storage"]) {
  try {
    return storage?.getItem(OFF_KEY) === "off";
  } catch {
    return false;
  }
}

/** The next song: at random, never the one that just played. */
function nextSong(
  songs: readonly RecordSong[],
  last: string,
  random: () => number,
) {
  const pool =
    songs.length > 1 ? songs.filter((song) => song.slug !== last) : songs;
  return pool[Math.floor(random() * pool.length) % pool.length] ?? null;
}

function createHoldMusic(options: HoldMusicOptions) {
  const timers: Timers = options.timers ?? {
      set: (fn, ms) => setTimeout(fn, ms),
      clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
    },
    random = options.random ?? Math.random,
    storage =
      options.storage === undefined
        ? typeof localStorage === "undefined"
          ? null
          : localStorage
        : options.storage,
    makeAudio = options.audio ?? (() => new Audio());
  const state = createCell<HoldMusicView>({
    song: null,
    playing: false,
    waiting: false,
    off: storedOff(storage),
  });
  let call: LiveCall["session"] | null = null,
    stopView: (() => void) | null = null,
    alone = false,
    wait: unknown = null,
    fade: unknown = null,
    el: AudioLike | null = null,
    songs: RecordSong[] | null = null,
    epoch = 0;
  const patch = (next: Partial<HoldMusicView>) =>
    state.update((value) => ({ ...value, ...next }));
  const wanted = () => alone && !state.peek().off;

  function fadeTo(target: number, ms: number, done?: () => void) {
    if (fade !== null) timers.clear(fade);
    fade = null;
    const audio = el;
    if (!audio) return;
    const steps = Math.max(1, Math.round(ms / FADE_STEP_MS)),
      from = audio.volume,
      by = (target - from) / steps;
    let step = 0;
    const tick = () => {
      step++;
      audio.volume = Math.min(
        1,
        Math.max(0, step >= steps ? target : from + by * step),
      );
      if (step >= steps) {
        fade = null;
        done?.();
      } else fade = timers.set(tick, FADE_STEP_MS);
    };
    fade = timers.set(tick, FADE_STEP_MS);
  }
  function speaker(audio: AudioLike) {
    const id = call ? call.devices.peek().speaker : SYSTEM_DEVICE;
    if (id && id !== SYSTEM_DEVICE && audio.setSinkId)
      void audio.setSinkId(id).catch(() => {});
  }
  async function start(song: RecordSong | null, resume: boolean) {
    if (!song) return;
    const at = epoch;
    if (!el) {
      el = makeAudio();
      el.addEventListener("ended", () => {
        if (wanted() && songs)
          void start(
            nextSong(songs, state.peek().song?.slug ?? "", random),
            false,
          );
        else patch({ playing: false });
      });
    }
    const audio = el;
    if (!resume) audio.src = songAudio(song);
    speaker(audio);
    audio.volume = 0;
    patch({ song, waiting: false });
    try {
      await audio.play();
    } catch {
      // The browser kept the page silent (no click on it yet): the card offers play.
      if (at === epoch) patch({ playing: false });
      return;
    }
    if (at !== epoch || !wanted()) return audio.pause();
    patch({ playing: true });
    fadeTo(HOLD_VOLUME, FADE_IN_MS);
  }
  async function begin() {
    wait = null;
    if (!wanted()) return patch({ waiting: false });
    const at = epoch;
    songs ??= await options.load().catch(() => []);
    if (!songs.length) songs = null;
    if (at !== epoch || !wanted()) return;
    if (!songs) return patch({ waiting: false });
    const now = state.peek().song;
    // Someone came and went: the same song, from where it stopped.
    if (now && el && !el.ended) return start(now, true);
    return start(nextSong(songs, now?.slug ?? "", random), false);
  }
  function settle() {
    if (wanted()) {
      if (!state.peek().playing && wait === null) {
        wait = timers.set(() => void begin(), HOLD_DELAY_MS);
        patch({ waiting: true });
      }
      return;
    }
    epoch++;
    if (wait !== null) timers.clear(wait);
    wait = null;
    patch({ waiting: false });
    if (state.peek().playing) {
      patch({ playing: false });
      const audio = el;
      fadeTo(0, FADE_OUT_MS, () => audio?.pause());
    }
  }
  /** Out of the call: silence, and the next call starts from a new song. */
  function stop() {
    epoch++;
    alone = false;
    if (wait !== null) timers.clear(wait);
    if (fade !== null) timers.clear(fade);
    wait = fade = null;
    if (el) {
      el.pause();
      el.src = "";
    }
    patch({ song: null, playing: false, waiting: false });
  }
  /** Each change of the call, not only who is in it: a song that the browser refused waits and tries again with it. */
  function hear(view: CallView) {
    alone = view.phase === "in" && view.others === 0;
    settle();
  }
  /** The call whose people I hear of: the live one. */
  function follow(live: LiveCall | null) {
    const next = live?.session ?? null;
    if (next === call) return;
    stopView?.();
    stopView = null;
    stop();
    call = next;
    if (!call) return;
    stopView = call.changed.on(hear);
    hear(call.state.peek());
  }
  const stopLive = options.hub.moved.on(follow);
  follow(options.hub.live.peek());
  return {
    state: state as Reading<HoldMusicView>,
    /** "Desligar a música" / "Ligar a música": on this device, for the next calls too. */
    toggle() {
      const off = !state.peek().off;
      try {
        storage?.setItem(OFF_KEY, off ? "off" : "on");
      } catch {
        // A private window: off for this tab only.
      }
      patch({ off });
      settle();
      // Turned on while alone: no second wait.
      if (!off && alone && wait !== null) {
        timers.clear(wait);
        void begin();
      }
    },
    /** "Próxima": another song now. */
    skip() {
      if (!songs || !wanted()) return;
      epoch++;
      void start(nextSong(songs, state.peek().song?.slug ?? "", random), false);
    },
    /** The browser blocked the sound: a click on the card plays it. */
    play() {
      const song = state.peek().song;
      if (song && wanted() && !state.peek().playing) void start(song, true);
    },
    dispose() {
      stopLive();
      stopView?.();
      stop();
    },
  };
}
export type HoldMusic = ReturnType<typeof createHoldMusic>;

let catalog: Promise<RecordSong[]> | null = null;
async function fetchRecords(): Promise<RecordSong[]> {
  try {
    const res = await client("/").api.records.$get();
    return res.ok ? (await res.json()).songs : [];
  } catch {
    return [];
  }
}
/** deco.records' songs, once per page load (asked again after a failure). */
function loadRecords(): Promise<RecordSong[]> {
  const now = (catalog ??= fetchRecords().then((songs) => {
    if (!songs.length) catalog = null;
    return songs;
  }));
  return now;
}

let shared: HoldMusic | null = null;
/** The app's hold music, on the app's call. */
export function holdMusic() {
  return (shared ??= createHoldMusic({
    hub: callHub(),
    load: loadRecords,
  }));
}

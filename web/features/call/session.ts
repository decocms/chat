// The room's call in this tab: one RTCPeerConnection to the Cloudflare Realtime SFU. It publishes the microphone
// (and the screen), and receives every track that the others in the call publish. The room says who is in the call
// (room.call, src/calls.ts); the Worker passes the WebRTC negotiation on to the SFU (callApi.ts).
import type { CallPeer } from "../../../shared/room";
import type { SendRoomCommand } from "../../../shared/commands";
import type { CallApi } from "./callApi";
import { isRecorder } from "../../../shared/call";
import type { Denoiser } from "./denoise";
import {
  audioDevices,
  canChooseOutput,
  chosenDevice,
  micConstraints,
  sinkId,
  storedDevice,
  storeDevice,
  SYSTEM_DEVICE,
  systemDeviceKey,
  type AudioDevice,
} from "./devices";
import { createCell, type Reading } from "../../lib/cell.svelte";
import { createEvent, type Occurrence } from "../../lib/event";
import { asError, createLogger } from "../../lib/logger";

const log = createLogger("call");

// The noise suppression (RNNoise, denoise.ts) is on unless the person turned it off on this device.
const DENOISE_KEY = "vb-call-denoise";
const denoiseStored = () => {
  try {
    return localStorage.getItem(DENOISE_KEY) !== "0";
  } catch {
    return true;
  }
};
/** Is the noise suppression on? It stays between calls, on this device. */
export const denoiseOn = createCell(
  typeof localStorage === "undefined" ? true : denoiseStored(),
);

/** Does this tab join the room's call by itself? Only the room's recorder (a browser the chat sends to record the
 *  call, recorder/container/main.ts) does, and only while a person is in the call and its last try did not fail. A
 *  person never does: only a click joins (Entrar na call, Iniciar call, Atender). */
export function joinsByItself(
  me: string,
  peers: readonly CallPeer[] | undefined,
  view: Pick<CallView, "phase" | "error">,
) {
  return (
    isRecorder(me) &&
    view.phase === "idle" &&
    view.error !== "mic" &&
    view.error !== "failed" &&
    !!peers?.some((peer) => !isRecorder(peer.email))
  );
}

type ShareNotice = "alone" | "idle" | "failed";
export type CallView = {
  phase: "idle" | "joining" | "in";
  muted: boolean;
  sharing: boolean;
  /** The screens that other people share, by email. More than one person can share at a time. */
  screens: Record<string, MediaStream>;
  /** The cameras of other people, by email. */
  cams: Record<string, MediaStream>;
  /** My camera is on, and its picture as my machine has it (the others get a smaller one). */
  camera: boolean;
  ownCam: MediaStream | null;
  /** Whose screen I chose to see (an email, mine too). "" = the first one. */
  watching: string;
  /** Who is speaking now (emails, mine too). */
  speaking: string[];
  /** My own screen while I share it, so I see what the others see. */
  own: MediaStream | null;
  error: "" | "mic" | "failed" | "dropped";
  /** A screen share was refused: the month's traffic budget is spent (the app offers Google Meet). */
  limit: boolean;
  /** Why my screen share stopped or did not start: nobody else is in the call, the screen did not change, or the
   *  call did not take it. A new object each time, so that the same reason twice is said twice. */
  notice: { why: ShareNotice } | null;
  /** The people I silenced for me only (emails): this tab does not play their voice; nobody else is told. */
  silenced: string[];
  /** How many other people are in the call (my other tabs and the recorder do not count). 0 while I am in: alone,
   *  and the hold music plays (holdMusic.ts). */
  others: number;
};
/** The microphones and outputs that this device has, and the ones the call uses now (SYSTEM_DEVICE: the system's).
 *  `output`: the browser can send the call's sound to an output that the page chooses (setSinkId). */
export type CallDevices = {
  inputs: AudioDevice[];
  outputs: AudioDevice[];
  mic: string;
  speaker: string;
  output: boolean;
};
const IDLE: CallView = {
  phase: "idle",
  muted: false,
  sharing: false,
  screens: {},
  cams: {},
  camera: false,
  ownCam: null,
  watching: "",
  speaking: [],
  own: null,
  error: "",
  limit: false,
  silenced: [],
  notice: null,
  others: 0,
};
const USAGE_MS = 30_000;
/** A track that the SFU did not give is asked for again after this long. */
const PULL_RETRY_MS = 3_000;
// A shared screen that does not change sends almost nothing. Under SCREEN_IDLE_BYTES in each report (30 seconds),
// SCREEN_IDLE_REPORTS times in a row (10 minutes), the share stops by itself. Tune these two with real screens.
const SCREEN_IDLE_BYTES = 50_000,
  SCREEN_IDLE_REPORTS = 20;
/** A shared screen goes out at 1080p and 30 frames a second at most (720p was hard to read, 2026-11-24). */
const SCREEN_LIMITS = {
  width: { max: 1920 },
  height: { max: 1080 },
  frameRate: { max: 30 },
};
/** Speaking: the level (RMS, 0 to 1) that counts as a voice, how often it is read, and how long the mark stays. */
const SPEAK_LEVEL = 0.02,
  SPEAK_MS = 200,
  SPEAK_HOLD_MS = 700;
type Wanted = { session: string; name: string };
const trackKey = (track: Wanted) => `${track.session}/${track.name}`;

// The browser cleans the microphone before it is sent: no room noise, no echo, an even level. Less noise is also
// more silence, and silence is not sent (withDtx). Each one is on unless the person turned it off on this device
// ("Mais opções"): a good headset or a studio microphone can sound better without them.
const MIC_CLEANUP = {
  noiseSuppression: true,
  echoCancellation: true,
  autoGainControl: true,
};
export type MicCleanup = typeof MIC_CLEANUP;
const CLEANUP_KEY = "vb-call-cleanup";
/** The cleanup stored on this device. Only known keys with a boolean value are kept; the rest is the default. */
function cleanupStored(raw: string | null): MicCleanup {
  const out = { ...MIC_CLEANUP };
  try {
    const saved = JSON.parse(raw ?? "{}") as Record<string, unknown>;
    for (const key of Object.keys(out) as (keyof MicCleanup)[])
      if (typeof saved[key] === "boolean") out[key] = saved[key];
  } catch {
    // A broken value: the defaults.
  }
  return out;
}
/** What the browser does to the microphone. It stays between calls, on this device. */
export const micCleanup = createCell<MicCleanup>(
  cleanupStored(
    typeof localStorage === "undefined"
      ? null
      : (() => {
          try {
            return localStorage.getItem(CLEANUP_KEY);
          } catch {
            return null;
          }
        })(),
  ),
);
// How loud I hear each person (email → 0 to 2; 1 is as sent), as on Discord: past 100% for a quiet microphone.
// It stays on this device, for the next calls too.
const VOLUMES_KEY = "vb-call-volumes";
export const MAX_VOLUME = 2;
/** The volumes stored on this device: only numbers from 0 to MAX_VOLUME are kept. */
function volumesStored(raw: string | null): Record<string, number> {
  const out: Record<string, number> = {};
  try {
    const saved = JSON.parse(raw ?? "{}") as Record<string, unknown>;
    for (const [email, value] of Object.entries(saved))
      if (typeof value === "number" && value >= 0 && value <= MAX_VOLUME)
        out[email] = value;
  } catch {
    // A broken value: everyone at 100%.
  }
  return out;
}
export const callVolumes = createCell<Record<string, number>>(
  volumesStored(
    typeof localStorage === "undefined"
      ? null
      : (() => {
          try {
            return localStorage.getItem(VOLUMES_KEY);
          } catch {
            return null;
          }
        })(),
  ),
);
/** Sets the cleanup, and keeps it on this device. */
export function saveCleanup(next: MicCleanup) {
  micCleanup.set(next);
  try {
    localStorage.setItem(CLEANUP_KEY, JSON.stringify(next));
  } catch {
    // Private mode: it lasts until the page closes.
  }
}
// The most that each kind of track sends. A voice is clear at 24 kbps; a 720p screen at 1.5 Mbps.
const MIC_MAX_BPS = 32_000,
  // The sound of a shared tab (a video, music) is richer than a voice.
  SCREEN_AUDIO_MAX_BPS = 64_000,
  SCREEN_MAX_BPS = 2_500_000;
// The camera is taken at 720p for my own view and sent at half of that (360p), 24 frames a second, 500 kbps at
// most: each person in the call receives one copy of each camera, so this number is the cost of a camera.
// (The first numbers, 15 frames and 200 kbps, gave 180p in practice: people asked for more, 2026-11-24.)
export const CAM_CAPTURE = {
  width: { ideal: 1280 },
  height: { ideal: 720 },
  frameRate: { ideal: 30 },
};
const CAM_SEND = {
  maxBitrate: 500_000,
  scaleResolutionDownBy: 2,
  maxFramerate: 24,
};
/** Opus stops sending in silence (DTX) when the description of the other side asks for it: this adds the ask to
 * each Opus line that does not have it. */
const withDtx = (sdp: string) =>
  sdp.replace(
    /^a=fmtp:(\d+) (.*useinbandfec=1.*)$/gm,
    (line: string, type: string, params: string) =>
      params.includes("usedtx") ? line : `a=fmtp:${type} ${params};usedtx=1`,
  );

/** Which tracks to start receiving and which to stop, from who is in the call and what this tab receives now. */
function planTracks(
  peers: readonly CallPeer[],
  mySession: string,
  pulled: Iterable<string>,
  /** The one session whose screen is received (null: none). Not given: every screen. */
  screenFrom?: string | null,
  cams = true,
) {
  const wanted = new Map<string, Wanted>();
  for (const peer of peers)
    if (peer.session !== mySession)
      for (const name of peer.tracks) {
        // The sound of a shared screen follows its picture (and goes on while this tab is hidden: screenFrom null).
        if (
          (name === "screen" || name === "screenaudio") &&
          screenFrom !== undefined &&
          (name === "screen" || screenFrom !== null) &&
          peer.session !== screenFrom
        )
          continue;
        if (name === "cam" && !cams) continue;
        const track = { session: peer.session, name };
        wanted.set(trackKey(track), track);
      }
  const have = new Set(pulled);
  return {
    pull: [...wanted].filter(([key]) => !have.has(key)).map(([, t]) => t),
    drop: [...have].filter((key) => !wanted.has(key)),
  };
}

const stopTracks = (stream: MediaStream | null) =>
  stream?.getTracks().forEach((track) => track.stop());

export function createCallSession(
  roomId: string,
  api: CallApi,
  send: SendRoomCommand,
  /** The thread that the person has open now. */
  thread: () => string,
) {
  const state = createCell<CallView>(IDLE),
    changed = createEvent<CallView>();
  /** Every change of the call: the value first, then those who act on it at once (hub.ts, holdMusic.ts). */
  const put = (next: CallView) => {
    state.set(next);
    changed.tell(next);
  };
  const devices = createCell<CallDevices>({
    inputs: [],
    outputs: [],
    mic: SYSTEM_DEVICE,
    speaker: SYSTEM_DEVICE,
    output: false,
  });
  let pc: RTCPeerConnection | null = null,
    session = "",
    mic: MediaStream | null = null,
    // What goes to the call in place of the microphone when the noise suppression is on, and the sender of it.
    denoiser: Denoiser | null = null,
    micSender: RTCRtpSender | null = null,
    screen: MediaStream | null = null,
    screenMid = "",
    screenAudioMid = "",
    // The screen on its way to this call: the picker is open (no stream yet), or the SFU answers. It belongs to the
    // call where the person pressed share. Whoever empties this turned it off.
    asked: { stream: MediaStream | null } | null = null,
    cam: MediaStream | null = null,
    camMid = "",
    camStop: (() => void) | undefined,
    peers: CallPeer[] = [],
    usageTimer: ReturnType<typeof setInterval> | undefined,
    reported = 0,
    self = "",
    retryTimer: ReturnType<typeof setTimeout> | undefined,
    screenSent = 0,
    idleReports = 0,
    sound: AudioContext | null = null,
    speakTimer: ReturnType<typeof setInterval> | undefined,
    // Each teardown (a hang-up, a drop, a failure) starts a new epoch. A step of the SFU that was on its way when
    // the call ended belongs to the old one: what it does or fails afterwards is no error of the call (a hang-up
    // showed "A call falhou", 2026-11-25).
    epoch = 0,
    queue: Promise<unknown> = Promise.resolve(),
    // A change of the microphone's track (another device, the noise suppression on or off) waits for the one before.
    micQueue: Promise<unknown> = Promise.resolve(),
    // The system's microphone as the last device list had it: a new one (a headset plugged in) is taken again.
    systemMic = "";
  /** key → mid of what this tab receives; mid → whose track it is; mid → the element that plays it. */
  const pulled = new Map<string, string>(),
    owners = new Map<string, { email: string; key: string }>(),
    players = new Map<string, HTMLAudioElement>(),
    // mid → the gain of a voice I hear past 100%. An element plays at most 100% (volume 1): past it, the voice goes
    // through Web Audio, and the element plays the louder copy.
    boosts = new Map<
      string,
      { raw: MediaStream; loud: MediaStream; gain: GainNode; stop(): void }
    >();
  /** Plays a received voice at the volume I chose for its person. */
  function loudness(mid: string) {
    const player = players.get(mid);
    if (!player) return;
    const volume = callVolumes.peek()[owners.get(mid)?.email ?? ""] ?? 1;
    let boost = boosts.get(mid);
    player.volume = Math.min(volume, 1);
    if (volume <= 1 || typeof AudioContext === "undefined") {
      if (!boost) return;
      boost.stop();
      boosts.delete(mid);
      player.srcObject = boost.raw;
      void player.play().catch(() => {});
      return;
    }
    if (!boost) {
      const raw = player.srcObject;
      if (!(raw instanceof MediaStream)) return;
      try {
        sound ??= new AudioContext();
        void sound.resume();
        const source = sound.createMediaStreamSource(raw),
          gain = sound.createGain(),
          out = sound.createMediaStreamDestination();
        source.connect(gain).connect(out);
        // Chrome gives Web Audio silence from a remote track that no element plays: this one plays it, muted.
        const keep = new Audio();
        keep.muted = true;
        keep.srcObject = raw;
        void keep.play().catch(() => {});
        boost = {
          raw,
          gain,
          loud: out.stream,
          stop() {
            source.disconnect();
            gain.disconnect();
            keep.srcObject = null;
          },
        };
      } catch {
        return; // No Web Audio: 100% is the most.
      }
      boosts.set(mid, boost);
      player.srcObject = boost.loud;
      void player.play().catch(() => {});
    }
    boost.gain.gain.value = volume;
  }
  /** One meter for each voice (a received track's mid, or "mic" for mine), and when each person was last heard. */
  const meters = new Map<
      string,
      { email: string; node: AnalyserNode; source: MediaStreamAudioSourceNode }
    >(),
    heard = new Map<string, number>();
  /** How loud my microphone is now, 0 to 100 (a meter in "Mais opções": the person sees that it hears them).
   *  It is in dB from -50 (silence) to 0, so a normal voice fills about half. */
  const micLevel = createCell(0);
  // "Ouvir meu microfone": my microphone as the call sends it (after the cleanups), played to me, as a sound test.
  const hearingMe = createCell(false);
  let echo: HTMLAudioElement | null = null;
  function refreshEcho() {
    if (!echo) return;
    const [raw] = mic?.getAudioTracks() ?? [];
    const sent = denoiser?.track ?? raw;
    echo.srcObject = sent ? new MediaStream([sent]) : null;
    void echo.play().catch(() => {});
  }
  function stopEcho() {
    if (echo) echo.srcObject = null;
    echo = null;
    hearingMe.set(false);
  }
  function listen(key: string, email: string, stream: MediaStream) {
    try {
      sound ??= new AudioContext();
      void sound.resume();
      const source = sound.createMediaStreamSource(stream),
        node = sound.createAnalyser();
      node.fftSize = 512;
      source.connect(node);
      meters.set(key, { email, node, source });
    } catch {
      // No meter: the call works, the speaking mark does not.
    }
  }
  function unlisten(key: string) {
    meters.get(key)?.source.disconnect();
    meters.delete(key);
  }
  function measure() {
    const samples = new Uint8Array(512),
      now = Date.now();
    for (const meter of meters.values()) {
      meter.node.getByteTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
      const rms = Math.sqrt(sum / samples.length);
      if (rms > SPEAK_LEVEL) heard.set(meter.email, now);
      if (meter === meters.get("mic"))
        micLevel.set(
          Math.round(
            Math.min(100, Math.max(0, (20 * Math.log10(rms || 1e-6) + 50) * 2)),
          ),
        );
    }
    const speaking = [...heard]
      .filter(([, at]) => now - at < SPEAK_HOLD_MS)
      .map(([email]) => email);
    const before = state.peek().speaking;
    if (
      speaking.length !== before.length ||
      speaking.some((email) => !before.includes(email))
    )
      patch({ speaking });
  }
  const patch = (next: Partial<CallView>) => put({ ...state.peek(), ...next });
  // The SFU takes one change to a session at a time: every negotiation waits for the one before it.
  const enqueue = (job: () => Promise<void>) => {
    const at = epoch;
    return (queue = queue
      .then(() => (at === epoch ? job() : undefined))
      .catch((error) => {
        if (at !== epoch) return;
        log.error("negotiation failed", { error: asError(error) });
        if (pc) patch({ error: "failed" });
      }));
  };
  /** This session leaves the room's call on the server. The route names the session, so a newer one of mine (another
   *  tab) stays; without the route, the room's socket says it. */
  const leaveServer = (gone: string) =>
    void api.leave(roomId, gone).catch(() => send({ t: "call.leave" }));
  const wire = (type: "offer" | "answer") => ({
    type,
    sdp: pc?.localDescription?.sdp ?? "",
  });

  async function cleaned(microphone: MediaStream) {
    // No Web Audio (an old browser, the unit tests): the raw microphone goes.
    if (typeof AudioContext === "undefined") return null;
    try {
      return await (await import("./denoise")).denoise(microphone);
    } catch (error) {
      log.error("noise suppression failed", { error: asError(error) });
      return null;
    }
  }
  function teardown(error: CallView["error"] = "") {
    epoch++;
    denoiser?.stop();
    denoiser = null;
    micSender = null;
    clearInterval(usageTimer);
    clearInterval(speakTimer);
    clearTimeout(retryTimer);
    document.removeEventListener("visibilitychange", onVisibility);
    navigator.mediaDevices?.removeEventListener?.(
      "devicechange",
      onDeviceChange,
    );
    systemMic = "";
    screenSent = idleReports = 0;
    for (const key of [...meters.keys()]) unlisten(key);
    heard.clear();
    void sound?.close().catch(() => {});
    sound = null;
    for (const player of players.values()) player.srcObject = null;
    for (const boost of boosts.values()) boost.stop();
    boosts.clear();
    stopEcho();
    dropAsked();
    for (const stream of [mic, screen]) stopTracks(stream);
    pc?.close();
    pc = null;
    camStop?.();
    camStop = undefined;
    mic = screen = cam = null;
    camMid = "";
    session = screenMid = screenAudioMid = "";
    reported = 0;
    pulled.clear();
    owners.clear();
    players.clear();
    put({ ...IDLE, error });
  }
  async function push(track: MediaStreamTrack, name: string) {
    // The connection of this call: a hang-up while the SFU answers closes it, and the steps after fail on it.
    const conn = pc;
    if (!conn) return "";
    const transceiver = conn.addTransceiver(track, { direction: "sendonly" });
    // The noise suppression switches the microphone's track on this sender.
    if (name === "mic") micSender = transceiver.sender;
    await conn.setLocalDescription(await conn.createOffer());
    const mid = transceiver.mid ?? "";
    const out = await api.tracks(roomId, {
      session,
      offer: wire("offer"),
      push: [{ mid, name }],
    });
    if (out === "limit" || !out.sessionDescription) {
      await conn.setLocalDescription({ type: "rollback" });
      return out === "limit" ? ("limit" as const) : "";
    }
    await conn.setRemoteDescription({
      type: out.sessionDescription.type,
      sdp: withDtx(out.sessionDescription.sdp),
    });
    // A ceiling for what this track sends. A browser that refuses it sends at its own rate.
    const sender = transceiver.sender,
      params = sender.getParameters();
    if (params.encodings[0]) {
      if (name === "cam") Object.assign(params.encodings[0], CAM_SEND);
      else
        params.encodings[0].maxBitrate =
          name === "mic"
            ? MIC_MAX_BPS
            : name === "screenaudio"
              ? SCREEN_AUDIO_MAX_BPS
              : SCREEN_MAX_BPS;
      // With little bandwidth, a screen keeps its sharpness (text) and a camera keeps its motion.
      params.degradationPreference =
        name === "screen" ? "maintain-resolution" : "balanced";
      await sender.setParameters(params).catch(() => {});
    }
    return mid;
  }
  async function sync() {
    if (!pc) return;
    // To spare traffic, one screen is received at a time: the one chosen, else the first. None while this tab is
    // hidden, or while I look at my own screen.
    const sharers = peers.filter(
        (peer) => peer.session !== session && peer.tracks.includes("screen"),
      ),
      watching = state.peek().watching,
      none =
        document.visibilityState === "hidden" ||
        (watching === self && !!screen),
      chosen = none
        ? null
        : ((sharers.find((peer) => peer.email === watching) ?? sharers[0])
            ?.session ?? null);
    // Cameras are received while this tab is on show, with a screen on the stage too (people asked to see the
    // faces while someone shares, 2026-11-24).
    const cams = document.visibilityState !== "hidden";
    const plan = planTracks(peers, session, pulled.keys(), chosen, cams);
    if (plan.drop.length) {
      const mids = plan.drop.flatMap((key) => pulled.get(key) ?? []);
      for (const key of plan.drop) pulled.delete(key);
      for (const mid of mids) {
        const player = players.get(mid);
        if (player) player.srcObject = null;
        players.delete(mid);
        boosts.get(mid)?.stop();
        boosts.delete(mid);
        unlisten(mid);
        const owner = owners.get(mid);
        if (owner?.key.endsWith("/screen")) {
          const { screens: all, watching } = state.peek();
          const { [owner.email]: _gone, ...screens } = all;
          patch({
            screens,
            watching: watching === owner.email ? "" : watching,
          });
        }
        if (owner?.key.endsWith("/cam")) {
          const { [owner.email]: _gone, ...cams } = state.peek().cams;
          patch({ cams });
        }
        owners.delete(mid);
      }
      // The SFU refuses to close a track that its publisher already stopped: nothing is left to do.
      await api.close(roomId, session, mids).catch(() => {});
    }
    if (!plan.pull.length || !pc) return;
    const out = await api.tracks(roomId, { session, pull: plan.pull });
    if (out === "limit" || !pc) return;
    // A track with an error is not kept, so the next change in the call asks for it again.
    let failed = false;
    (out.tracks ?? []).forEach((track, index) => {
      const want = plan.pull[index];
      if (!want || !track.mid || track.errorCode) {
        failed = true;
        return;
      }
      const key = trackKey(want);
      pulled.set(key, track.mid);
      owners.set(track.mid, {
        key,
        email: peers.find((p) => p.session === want.session)?.email ?? "",
      });
    });
    if (out.requiresImmediateRenegotiation && out.sessionDescription) {
      await pc.setRemoteDescription(out.sessionDescription);
      await pc.setLocalDescription(await pc.createAnswer());
      await api.answer(roomId, session, wire("answer"));
    }
    if (failed) {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => void enqueue(sync), PULL_RETRY_MS);
    }
  }
  function received(event: RTCTrackEvent) {
    const mid = event.transceiver.mid ?? "",
      stream = new MediaStream([event.track]);
    const email = owners.get(mid)?.email ?? "";
    if (event.track.kind === "video") {
      const kind = owners.get(mid)?.key.endsWith("/cam") ? "cams" : "screens";
      patch({ [kind]: { ...state.peek()[kind], [email]: stream } });
      return;
    }
    const player = new Audio();
    player.srcObject = stream;
    player.muted = state.peek().silenced.includes(email);
    void sink(player, devices.peek().speaker);
    void player.play().catch(() => {});
    players.set(mid, player);
    loudness(mid);
    // The sound of a shared screen is no voice: it does not light the sharer's speaking mark.
    if (!owners.get(mid)?.key.endsWith("/screenaudio"))
      listen(mid, email, stream);
  }
  /** The bytes this tab received since its last report, for the month's traffic budget (src/calls.ts). */
  async function reportUsage() {
    if (!pc) return;
    let total = 0,
      sent = 0;
    (await pc.getStats()).forEach(
      (stat: {
        type?: string;
        mid?: string;
        bytesReceived?: number;
        bytesSent?: number;
      }) => {
        if (stat.type === "inbound-rtp") total += stat.bytesReceived ?? 0;
        // Only the screen's own track: a camera that is on must not hide a screen that stands still.
        if (stat.type === "outbound-rtp" && screenMid && stat.mid === screenMid)
          sent += stat.bytesSent ?? 0;
      },
    );
    send({ t: "call.beat" });
    if (total > reported) send({ t: "call.usage", bytes: total - reported });
    reported = total;
    // My screen did not change for a long time: stop it, the others see a still picture for nothing.
    idleReports =
      state.peek().sharing && sent - screenSent < SCREEN_IDLE_BYTES
        ? idleReports + 1
        : 0;
    screenSent = sent;
    if (idleReports >= SCREEN_IDLE_REPORTS) stopShare("idle");
  }
  /** Turns off the screen that is on its way. With the picker still open there is nothing to turn off yet: the
   *  answer finds another `asked`, and goes off when it comes. */
  function dropAsked() {
    stopTracks(asked?.stream ?? null);
    asked = null;
  }
  /** Asks for a screen and sends it to this call. Each way out without a share turns off the picture and the sound. */
  async function askScreen() {
    const mine: { stream: MediaStream | null } = { stream: null };
    asked = mine;
    let stream: MediaStream;
    try {
      // With the sound of the tab, when the person ticks "share tab audio" in the picker (Chrome; Firefox and Safari
      // give none). It goes to the call as its own track and, since the recorder hears every audio track, to the
      // recording. The call's own tab is left out of the picker and no system sound is offered: both would send
      // the voices of the call back to it.
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: SCREEN_LIMITS,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        selfBrowserSurface: "exclude",
        systemAudio: "exclude",
      } as DisplayMediaStreamOptions);
    } catch (error) {
      if (asked !== mine) return;
      asked = null;
      // The person closed the picker: nothing to say.
      if (asError(error).name === "NotAllowedError") return;
      log.error("screen capture failed", { error: asError(error) });
      return say("failed");
    }
    const refuse = (why: ShareNotice) => {
      stopTracks(stream);
      if (asked === mine) asked = null;
      // Out of every call there is no share to speak of, and the notice would wait for the next time the room opens.
      if (state.peek().phase !== "idle") say(why);
    };
    // The call of this share is over. It never passes to a later one.
    if (asked !== mine) return refuse("failed");
    // Everybody left while the picker was open.
    if (peers.length < 2) return refuse("alone");
    const [track] = stream.getVideoTracks();
    if (!track) return refuse("failed");
    mine.stream = stream;
    // The browser's own "stop sharing" button, also before the SFU answers.
    track.onended = () => {
      if (asked === mine) dropAsked();
      else if (screen === stream) stopShare();
    };
    // Text first: the browser keeps the picture sharp and sends fewer frames.
    track.contentHint = "detail";
    await enqueue(async () => {
      if (asked !== mine) return;
      const at = epoch,
        sent: string[] = [];
      try {
        const mid = await push(track, "screen");
        if (asked === mine && (!mid || mid === "limit")) {
          if (!mid) return refuse("failed");
          dropAsked();
          return patch({ limit: true });
        }
        if (mid && mid !== "limit") sent.push(mid);
        // The sound is not worth a failed share: without it, the screen goes on alone.
        const [sound] = stream.getAudioTracks();
        if (sound && asked === mine) {
          const audioMid = await push(sound, "screenaudio").catch(() => "");
          if (audioMid && audioMid !== "limit") sent.push(audioMid);
        }
      } catch (error) {
        // Stopped meanwhile (the call ended, or the person stopped it): not a failure to tell.
        if (asked !== mine) return;
        log.error("screen share failed", { error: asError(error) });
        return refuse("failed");
      }
      if (asked !== mine) {
        // Stopped while the SFU answered, and the call goes on: the others must not wait for its picture.
        if (at === epoch && sent.length)
          await api
            .close(roomId, session, sent, ["screen", "screenaudio"])
            .catch((error) =>
              log.error("screen close failed", { error: asError(error) }),
            );
        return;
      }
      asked = null;
      screen = stream;
      [screenMid = "", screenAudioMid = ""] = sent;
      patch({ sharing: true, own: stream });
      await sync();
    });
  }
  const say = (why: ShareNotice) => patch({ notice: { why } });
  function stopShare(why?: ShareNotice) {
    if (!state.peek().sharing) return;
    const mids = [screenMid, screenAudioMid].filter(Boolean);
    stopTracks(screen);
    screen = null;
    screenMid = screenAudioMid = "";
    idleReports = 0;
    patch({ sharing: false, own: null, notice: why ? { why } : null });
    void enqueue(() =>
      api.close(roomId, session, mids, ["screen", "screenaudio"]),
    );
    void enqueue(sync);
  }
  const onVisibility = () => void enqueue(sync);

  const micStep = <T>(job: () => Promise<T>) => {
    const step = micQueue.then(job);
    micQueue = step.catch(() => {});
    return step;
  };
  /** Sends the call's sound of one person to an output. A browser without setSinkId plays it on the system's. */
  async function sink(player: HTMLAudioElement, id: string) {
    if (!canChooseOutput()) return true;
    try {
      await player.setSinkId(sinkId(id));
      return true;
    } catch {
      return false;
    }
  }
  async function useSpeaker(id: string) {
    devices.update((value) => ({ ...value, speaker: id }));
    const done = await Promise.all(
      [...players.values(), ...(echo ? [echo] : [])].map((p) => sink(p, id)),
    );
    if (done.every(Boolean) || id === SYSTEM_DEVICE) return true;
    // The output went away while it was chosen: the system's plays everything.
    await useSpeaker(SYSTEM_DEVICE);
    return false;
  }
  /** Changes the microphone in the call: a new track of that device goes to the SFU in place of the old one, with
   *  the same cleanup, the same mute and the noise suppression if it is on. The old track stops. false: the device
   *  did not open, and the old microphone stays. */
  function useMic(id: string) {
    const at = epoch;
    return micStep(async () => {
      if (at !== epoch || !mic || !micSender) return false;
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: micConstraints(micCleanup.peek(), id, true),
        });
      } catch {
        return false;
      }
      const [track] = stream.getAudioTracks();
      const next = track && denoiser ? await cleaned(stream) : null;
      const sender = micSender;
      if (!track || at !== epoch || !sender || !mic) {
        next?.stop();
        stream.getTracks().forEach((one) => one.stop());
        return false;
      }
      track.enabled = !state.peek().muted;
      try {
        await sender.replaceTrack(next?.track ?? track);
      } catch {
        next?.stop();
        stream.getTracks().forEach((one) => one.stop());
        return false;
      }
      denoiser?.stop();
      mic.getTracks().forEach((one) => one.stop());
      mic = stream;
      denoiser = next;
      refreshEcho();
      watchMic(track);
      unlisten("mic");
      listen("mic", self, stream);
      devices.update((value) => ({ ...value, mic: id }));
      return true;
    });
  }
  /** A microphone that is unplugged ends its track: the call takes the device that is left. */
  function watchMic(track: MediaStreamTrack) {
    track.onended = () => {
      if (mic?.getAudioTracks()[0] === track) void refreshDevices(true);
    };
  }
  /** Reads the devices again. The call follows: a chosen device that went away gives the system's, and one that
   *  came back is used again. `ended`: the microphone in use stopped, so it is taken again. */
  async function refreshDevices(ended = false) {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    let list: MediaDeviceInfo[];
    try {
      list = await navigator.mediaDevices.enumerateDevices();
    } catch {
      return;
    }
    const inputs = audioDevices(list, "audioinput"),
      outputs = audioDevices(list, "audiooutput"),
      output = canChooseOutput(),
      wantMic = chosenDevice(inputs, storedDevice("audioinput")),
      wantSpeaker = output
        ? chosenDevice(outputs, storedDevice("audiooutput"))
        : SYSTEM_DEVICE,
      system = systemDeviceKey(list, "audioinput"),
      now = devices.peek();
    const newSystem =
      wantMic === SYSTEM_DEVICE &&
      !!systemMic &&
      !!system &&
      system !== systemMic;
    systemMic = system;
    devices.update((value) => ({ ...value, inputs, outputs, output }));
    if (state.peek().phase !== "in") return;
    if (ended || newSystem || wantMic !== now.mic)
      void useMic(wantMic).then((done) => {
        // The chosen one did not open after the old one stopped: the system's, so the call still hears me.
        if (!done && ended && wantMic !== SYSTEM_DEVICE)
          void useMic(SYSTEM_DEVICE);
      });
    if (wantSpeaker !== now.speaker) void useSpeaker(wantSpeaker);
  }
  const onDeviceChange = () => void refreshDevices();

  return {
    state: state as Reading<CallView>,
    /** The call changed (each change, also who speaks): for what must happen at once. The app's hub hears it first. */
    changed: changed as Occurrence<CallView>,
    /** The room's word on who is in the call. Missing from it while in the call = this tab was dropped. */
    /** `me`: who I am (my own mark in the list). Hearing that a call is on never joins this tab: only a click
     *  (Entrar na call, Iniciar call, Atender) does. A room that joined by itself kept every visitor in its call once
     *  the call outlived the room's view (hub.ts): Viktor, 2026-11-25, "everybody joined every call". */
    setPeers(next: readonly CallPeer[] | undefined, me = "") {
      // The recorder (shared/call.ts) is in the list, and is not a person: nobody receives its tracks, and it
      // does not count as company.
      const all = [...(next ?? [])];
      peers = all.filter((peer) => !isRecorder(peer.email));
      self = me || self;
      const others = new Set(
        peers.map((peer) => peer.email).filter((email) => email !== self),
      ).size;
      if (state.peek().others !== others) patch({ others });
      if (state.peek().phase !== "in") return;
      if (!all.some((peer) => peer.session === session)) teardown("dropped");
      else {
        // Nobody is left to see my screen.
        if (peers.length < 2) {
          if (asked?.stream) {
            dropAsked();
            say("alone");
          }
          stopShare("alone");
        }
        void enqueue(sync);
      }
    },
    /** `record: false`: a call without recording (a casual chat); it counts only for the call that this join starts. */
    join(muted = false, record = true) {
      if (state.peek().phase !== "idle") return;
      put({
        ...IDLE,
        phase: "joining",
        muted,
        others: state.peek().others,
      });
      // Asked for inside the click, before any await: browsers want the gesture.
      // The microphone chosen on this device, if it is there; else the browser's own.
      const wanted = storedDevice("audioinput");
      const media = navigator.mediaDevices.getUserMedia({
        audio: micConstraints(micCleanup.peek(), wanted, false),
      });
      const at = epoch;
      let joined = "";
      void (async () => {
        let stream: MediaStream;
        try {
          stream = await media;
        } catch {
          if (at === epoch) teardown("mic");
          return;
        }
        // Hung up before the microphone came.
        if (at !== epoch) return stream.getTracks().forEach((t) => t.stop());
        mic = stream;
        try {
          joined = await api.join(roomId, thread(), record);
          // Hung up while the room let me in: that session leaves at once, the room does not keep me in the call.
          if (at !== epoch) return leaveServer(joined);
          session = joined;
          // ponytail: STUN only. A network that blocks UDP needs Cloudflare TURN credentials here.
          pc = new RTCPeerConnection({
            iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }],
            bundlePolicy: "max-bundle",
          });
          pc.ontrack = received;
          const [track] = mic.getAudioTracks();
          // The mute now, not the one of the click that joined: the stage shows its mute button while the call
          // starts, and a click there must hold (else the person is heard while the button says muted).
          if (track) track.enabled = !state.peek().muted;
          if (track) watchMic(track);
          // The browser can give another microphone than the one asked for (it is not plugged in): the system's.
          devices.update((value) => ({
            ...value,
            mic:
              wanted !== SYSTEM_DEVICE &&
              track?.getSettings().deviceId === wanted
                ? wanted
                : SYSTEM_DEVICE,
            speaker: SYSTEM_DEVICE,
          }));
          // The call gets the cleaned microphone; the raw one stays for mute and for the speaking mark. If the
          // cleaning does not start (an old browser), the raw microphone goes.
          const clean = track && denoiseOn.peek() ? await cleaned(mic) : null;
          if (at !== epoch) {
            clean?.stop();
            return leaveServer(joined);
          }
          denoiser = clean;
          const mid = track ? await push(denoiser?.track ?? track, "mic") : "";
          if (at !== epoch) return leaveServer(joined);
          if (!mid) return teardown("failed");
          usageTimer = setInterval(() => void reportUsage(), USAGE_MS);
          listen("mic", self, mic);
          speakTimer = setInterval(measure, SPEAK_MS);
          document.addEventListener("visibilitychange", onVisibility);
          navigator.mediaDevices.addEventListener?.(
            "devicechange",
            onDeviceChange,
          );
          patch({ phase: "in" });
          // Now with the labels (the microphone is allowed): the lists, and the output chosen on this device.
          void refreshDevices();
          send({ t: "call.mute", muted: state.peek().muted });
          send({ t: "call.beat" });
          void enqueue(sync);
        } catch (error) {
          if (at !== epoch) {
            if (joined) leaveServer(joined);
            return;
          }
          log.error("join failed", { error: asError(error) });
          teardown("failed");
        }
      })();
    },
    leave() {
      if (state.peek().phase === "idle") return;
      // Still joining with no session yet: the join, when the room answers, leaves that session (join).
      if (session) leaveServer(session);
      teardown();
    },
    /** Noise suppression on or off: in the call now, and in the next calls on this device. */
    async toggleDenoise() {
      const on = !denoiseOn.peek();
      denoiseOn.set(on);
      try {
        localStorage.setItem(DENOISE_KEY, on ? "1" : "0");
      } catch {
        // Private mode: it lasts until the page closes.
      }
      await micStep(async () => {
        const [track] = mic?.getAudioTracks() ?? [];
        if (!micSender || !mic || !track) return;
        if (on && !denoiser) {
          const at = epoch,
            clean = await cleaned(mic);
          if (at !== epoch) return clean?.stop();
          denoiser = clean;
        }
        await micSender
          ?.replaceTrack(on && denoiser ? denoiser.track : track)
          .catch(() => {});
        if (!on) {
          denoiser?.stop();
          denoiser = null;
        }
        refreshEcho();
      });
    },
    /** One of the browser's cleanups on or off: in the call now (the microphone opens again with it), and in the
     *  next calls on this device. false: the microphone did not open again, and the cleanup stays as it was. */
    async toggleCleanup(key: keyof MicCleanup) {
      const before = micCleanup.peek();
      const next = { ...before, [key]: !before[key] };
      micCleanup.set(next);
      if (state.peek().phase === "in" && !(await useMic(devices.peek().mic))) {
        micCleanup.set(before);
        return false;
      }
      saveCleanup(next);
      return true;
    },
    /** Am I hearing my own microphone ("Ouvir meu microfone")? */
    hearingMe: hearingMe as Reading<boolean>,
    /** Hear my own microphone as the others get it, or stop. Only in a call. */
    toggleHearMe() {
      if (echo) return stopEcho();
      if (state.peek().phase !== "in") return;
      echo = new Audio();
      void sink(echo, devices.peek().speaker);
      refreshEcho();
      hearingMe.set(true);
    },
    /** How loud my microphone is now, 0 to 100. */
    micLevel: micLevel as Reading<number>,
    /** The devices of this machine and the ones in use (the stage's menu). */
    devices: devices as Reading<CallDevices>,
    /** Reads the devices again (the menu opens: a device may be new). */
    refreshDevices() {
      void refreshDevices();
    },
    /** Another microphone, in the call now and in the next calls on this device. false: it did not open. */
    async chooseMic(id: string) {
      storeDevice("audioinput", id);
      if (state.peek().phase !== "in") {
        devices.update((value) => ({ ...value, mic: id }));
        return true;
      }
      return useMic(id);
    },
    /** Another output for the call's sound, now and in the next calls on this device. false: it did not play. */
    async chooseSpeaker(id: string) {
      storeDevice("audiooutput", id);
      const done = await useSpeaker(id);
      if (!done) storeDevice("audiooutput", SYSTEM_DEVICE);
      return done;
    },
    /** Silence a person for me only ("Silenciar pra mim"), or hear them again. Their microphone stays on for the
     *  others: only this tab stops playing their voice. */
    toggleSilence(email: string) {
      if (state.peek().phase === "idle") return;
      const now = state.peek().silenced,
        on = !now.includes(email);
      for (const [mid, player] of players)
        if (owners.get(mid)?.email === email) player.muted = on;
      patch({
        silenced: on ? [...now, email] : now.filter((one) => one !== email),
      });
    },
    /** How loud I hear a person, 0 to MAX_VOLUME (1 is as sent): now, and in the next calls on this device. */
    setVolume(email: string, volume: number) {
      const next = {
        ...callVolumes.peek(),
        [email]: Math.min(MAX_VOLUME, Math.max(0, volume)),
      };
      callVolumes.set(next);
      try {
        localStorage.setItem(VOLUMES_KEY, JSON.stringify(next));
      } catch {
        // Private mode: it lasts until the page closes.
      }
      for (const mid of players.keys())
        if ((owners.get(mid)?.email ?? "") === email) loudness(mid);
    },
    toggleMute() {
      const muted = !state.peek().muted;
      const [track] = mic?.getAudioTracks() ?? [];
      if (track) track.enabled = !muted;
      // Off = a track that is disabled. It gives silence, and silence is not sent (withDtx). The sender keeps its
      // track: the SFU refuses to give the others a track that never sent anything (empty_track_error).
      patch({ muted });
      send({ t: "call.mute", muted });
    },
    share() {
      // One at a time: a second press with the picker open, or while the SFU answers, does nothing.
      if (state.peek().phase !== "in" || state.peek().sharing || asked) return;
      // A screen is for someone to see: alone in the call, there is no share.
      if (peers.length < 2) return say("alone");
      patch({ notice: null });
      void askScreen();
    },
    stopShare() {
      stopShare();
    },
    /** My camera, as the person confirmed it (CameraDialog): the stream to send, and what stops it. */
    startCamera(stream: MediaStream, stop: () => void) {
      // `camStop` is there from the start: a hang-up while the SFU answers turns the camera off too.
      if (state.peek().phase !== "in" || camStop) return stop();
      camStop = stop;
      void enqueue(async () => {
        const [track] = stream.getVideoTracks();
        const mid = track ? await push(track, "cam") : "";
        if (camStop !== stop || !mid || mid === "limit") return;
        cam = stream;
        camMid = mid;
        patch({ camera: true, ownCam: stream });
      }).then(() => {
        // The call did not take it (a limit, a failed request): it does not stay on.
        if (camStop !== stop || cam === stream) return;
        camStop = undefined;
        stop();
      });
    },
    stopCamera() {
      if (!state.peek().camera) return;
      const mid = camMid;
      camStop?.();
      cam = null;
      camStop = undefined;
      camMid = "";
      patch({ camera: false, ownCam: null });
      void enqueue(() => api.close(roomId, session, [mid], ["cam"]));
    },
    /** Choose whose screen to see. Only that one is received. */
    watch(email: string) {
      patch({ watching: email });
      void enqueue(sync);
    },
    dismissLimit() {
      patch({ limit: false });
    },
  };
}
export type CallSession = ReturnType<typeof createCallSession>;

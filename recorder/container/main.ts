// The recorder of one call. It runs in a container (../src/index.ts starts it and posts the job to /record).
// A Chromium without a window opens the room as the room's recorder (a link that the chat signed), joins the call
// as the page does for any person, and records what a person would see and hear. When the people leave, ffmpeg
// makes the mp4 that Grain takes, the file goes to Grain, and the chat gets the link for the room.
// Plain Node 24 (it runs .ts by type stripping): only types that can be erased.
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, openAsBlob, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { chromium, type Page } from "playwright-core";
import { addMark, attribute, callLanguage, countWords, liveCut, liveLines, strayPart, UNKNOWN, type LiveTurn, type Piece, type Turn } from "./attribute.ts";
import { shareWith, type GrainUser } from "./share.ts";

/** `recorder`: the address of the recorder's Worker, which has the speech-to-text (POST /transcribe). */
type Job = { room: string; joinUrl: string; recorder?: string; title?: string };
const GRAIN = "https://api.grain.com/_/public-api/v2/";
const PLAYLIST = "Calls do deco.chat";
const RAW = "/tmp/call.webm", OUT = "/tmp/call.mp4";
/** The audio goes to the speech-to-text in parts of this many seconds (about 1.2 MB each). */
const PART_S = 300;
/** Nobody but the recorder for this long: the call is over. */
const ALONE_S = 15;
/** Grain takes 3 hours in one file. */
const MAX_S = 3 * 3600 - 120;
/** The call is told how long it has been recorded every this many seconds. */
const NOTICE_S = 40 * 60;
const log = (...parts: unknown[]) => console.log(new Date().toISOString(), ...parts);

/** In the page: mixes the voices, draws the frame (the screen, or who speaks) and records the two. `live`: the
 *  voices also go out while the call is on (recorderLive), one part for each person's turn (liveCut), for the live
 *  transcript. */
function recordInPage(live: boolean) {
  const w = window as unknown as { pcs: RTCPeerConnection[]; recorderChunk(data: string): Promise<void>; recorderLive(part: LivePart): Promise<void>; liveCut: typeof liveCut; recorderStop?: () => Promise<{ names: string[]; marks: [string, number][] }> };
  const pc = w.pcs.at(-1);
  if (!pc) throw new Error("the call's connection was not found");
  const audio = new AudioContext(), mix = audio.createMediaStreamDestination(), heard = new Set<string>();
  void audio.resume();
  // A silent source keeps the mix alive while nobody talks.
  const idle = audio.createGain(), tone = audio.createOscillator();
  idle.gain.value = 0;
  tone.connect(idle).connect(mix);
  tone.start();
  const W = 1280, H = 720;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  const names = new Set<string>();
  // Who speaks, each 200 ms, in milliseconds from the start of the recording: the transcript's names come from it.
  const marks: [string, number][] = [];
  let began = 0;
  type Person = { name: string; speaking: boolean; cam: HTMLVideoElement | null; face: HTMLImageElement | null };
  const people = (): Person[] =>
    [...document.querySelectorAll<HTMLElement>("[data-call-tile], [data-call-people] li")]
      .map((el) => {
        const cam = el.querySelector<HTMLVideoElement>("video"), face = el.querySelector<HTMLImageElement>("img");
        return {
          name: (el.innerText || "").trim().split("\n")[0] ?? "",
          speaking: el.hasAttribute("data-speaking") || !!el.querySelector("[data-speaking]"),
          cam: cam && cam.videoWidth ? cam : null,
          face: face && face.complete && face.naturalWidth ? face : null,
        };
      })
      .filter((p) => p.name);
  const hue = (name: string) => [...name].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 360, 7);
  // A person: the camera when it is on, else the picture or a colored disc with the initial. Green = speaking.
  function draw(p: Person, cx: number, cy: number, size: number) {
    if (!ctx) return;
    ctx.save();
    if (p.cam) {
      const w0 = (size * 16) / 9, s = Math.max(w0 / p.cam.videoWidth, size / p.cam.videoHeight);
      ctx.beginPath();
      ctx.roundRect(cx - w0 / 2, cy - size / 2, w0, size, 16);
      ctx.clip();
      ctx.drawImage(p.cam, cx - (p.cam.videoWidth * s) / 2, cy - (p.cam.videoHeight * s) / 2, p.cam.videoWidth * s, p.cam.videoHeight * s);
      ctx.restore();
      ctx.save();
      if (p.speaking) {
        ctx.lineWidth = Math.max(4, size / 40);
        ctx.strokeStyle = "#3ddc68";
        ctx.beginPath();
        ctx.roundRect(cx - w0 / 2, cy - size / 2, w0, size, 16);
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.save();
      ctx.clip();
      if (p.face) ctx.drawImage(p.face, cx - size / 2, cy - size / 2, size, size);
      else {
        ctx.fillStyle = `hsl(${hue(p.name)} 55% 38%)`;
        ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
        ctx.fillStyle = "#fff";
        ctx.font = `600 ${size * 0.45}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText((p.name[0] ?? "").toUpperCase(), cx, cy + size * 0.03);
      }
      ctx.restore();
      if (p.speaking) {
        ctx.lineWidth = Math.max(4, size / 24);
        ctx.strokeStyle = "#3ddc68";
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.fillStyle = p.speaking ? "#3ddc68" : "#ddd";
    ctx.font = `${Math.max(18, size / 9)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(p.name, cx, cy + size / 2 + 10);
  }
  let last = "";
  // The live part that records now, and whose turn it is.
  let part: MediaRecorder | null = null, turn: LiveTurn | null = null, liveSent = Promise.resolve();
  const at = () => Math.round(performance.now() - began);
  const livePart = () => {
    const recording = new MediaRecorder(new MediaStream(mix.stream.getAudioTracks()), { mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 32_000 });
    const start = at(), chunks: Blob[] = [];
    recording.ondataavailable = (event) => chunks.push(event.data);
    const stopped = new Promise<void>((done) => (recording.onstop = () => done()));
    liveSent = liveSent.then(async () => {
      await stopped;
      const end = at();
      await w.recorderLive({ audio: await base64(new Blob(chunks)), start, end, marks: marks.filter(([, t]) => t >= start - 5000 && t <= end + 5000) });
    });
    recording.start();
    part = recording;
  };
  const timer = setInterval(() => {
    for (const r of pc.getReceivers())
      if (r.track.kind === "audio" && !heard.has(r.track.id)) {
        heard.add(r.track.id);
        audio.createMediaStreamSource(new MediaStream([r.track])).connect(mix);
      }
    const who = people();
    who.forEach((p) => names.add(p.name));
    if (began) for (const p of who) if (p.speaking) marks.push([p.name, Math.round(performance.now() - began)]);
    if (began && live) {
      const next = w.liveCut(turn, who.filter((p) => p.speaking).map((p) => p.name), Math.round(performance.now() - began));
      if (next.cut) part?.stop();
      if (next.turn && (next.cut || !turn)) livePart();
      turn = next.turn;
    }
    // On the stage: who speaks now, else who spoke last.
    last = who.find((p) => p.speaking)?.name ?? (who.some((p) => p.name === last) ? last : (who[0]?.name ?? ""));
    const main = who.find((p) => p.name === last), rest = who.filter((p) => p !== main);
    ctx.fillStyle = "#111";
    ctx.fillRect(0, 0, W, H);
    const screen = [...document.querySelectorAll<HTMLVideoElement>("[data-call-stage] video:not([data-call-cam])")].find((v) => v.videoWidth > 0);
    if (screen) {
      // The shared screen takes the frame; the people go in a column at the right, the speaker first.
      const aw = W - 200, s = Math.min(aw / screen.videoWidth, H / screen.videoHeight), dw = screen.videoWidth * s, dh = screen.videoHeight * s;
      ctx.drawImage(screen, (aw - dw) / 2, (H - dh) / 2, dw, dh);
      [...(main ? [main] : []), ...rest].slice(0, 4).forEach((p, i) => draw({ ...p, cam: null }, W - 100, 90 + i * 170, 110));
    } else if (main) {
      draw(main, W / 2, rest.length ? 290 : 330, main.cam ? 400 : 300);
      const shown = rest.slice(0, 6), gap = Math.min(190, (W - 80) / Math.max(shown.length, 1));
      shown.forEach((p, i) => draw(p, W / 2 + (i - (shown.length - 1) / 2) * gap, 610, 90));
    }
  }, 200);
  const stream = new MediaStream([...canvas.captureStream(5).getVideoTracks(), ...mix.stream.getAudioTracks()]);
  const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8,opus", videoBitsPerSecond: 600_000, audioBitsPerSecond: 64_000 });
  const base64 = async (blob: Blob) => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = "";
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(text);
  };
  // Each second of the recording leaves the page at once: a long call does not stay in the page's memory.
  let sent = Promise.resolve();
  recorder.ondataavailable = (event) => {
    sent = sent.then(async () => w.recorderChunk(await base64(event.data)));
  };
  recorder.start(1000);
  began = performance.now();
  w.recorderStop = async () => {
    clearInterval(timer);
    if (turn) part?.stop();
    await new Promise<void>((done) => {
      recorder.onstop = () => done();
      recorder.stop();
    });
    await Promise.all([sent, liveSent]);
    return { names: [...names], marks };
  };
}

/** The people the recorder sees in the call, or null when the call's screen is closed. The page can close it by
 *  itself (since #427 a person who joins while the room loads gets it closed). Closed: the recorder opens it again,
 *  because it records that screen. */
const humans = (page: Page) =>
  page.evaluate(() => {
    if (!document.querySelector("[data-call-stage]")) {
      document.querySelector<HTMLElement>("[data-call-panel-open], [data-call-on]")?.click();
      return null;
    }
    return document.querySelectorAll("[data-call-tile], [data-call-people] li").length;
  });

function run(command: string, args: string[]) {
  return new Promise<void>((done, fail) => {
    const child = spawn(command, args, { stdio: ["ignore", "inherit", "inherit"] });
    child.on("error", fail);
    child.on("exit", (code) => (code === 0 ? done() : fail(new Error(`${command} exited with ${code}`))));
  });
}

async function grain(method: string, path: string, body?: unknown) {
  const res = await fetch(GRAIN + path, {
    method,
    headers: { authorization: `Bearer ${process.env.GRAIN_API_TOKEN}`, "public-api-version": "2026-10-01", "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!res.ok) throw new Error(`grain ${path} ${res.status} ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as Record<string, unknown>;
}

/** The mp4 goes to Grain; answers the recording's id and its address there. */
async function toGrain(title: string, started: Date, names: string[], lines: Line[], language: string) {
  // With our transcript, Grain shows each person's name. Without it, Grain transcribes and names nobody.
  const key = (name: string) => `p${[...new Set([...names, UNKNOWN])].indexOf(name)}`;
  const spoke = lines.some((line) => line.name === UNKNOWN) ? [...names, UNKNOWN] : names;
  // Grain wants ordered segments that do not overlap, each with text and an end after its start (a 400 "Transcript
  // segment..." lost a whole 1 hour call on 2026-12-02). So: fix the lines, and if Grain still refuses the
  // transcript, send the file without it (Grain transcribes it itself, with no names). The recording matters more.
  let last = 0;
  const segments = [...lines]
    .sort((x, y) => x.start - y.start)
    .flatMap((line) => {
      const start = Math.max(Math.round(line.start), last), end = Math.max(Math.round(line.end), start + 1), text = line.text.trim();
      if (!text) return [];
      last = end;
      return [{ speaker_key: key(line.name), start, end, text }];
    });
  const create = (withTranscript: boolean) =>
    grain("POST", "uploads/create", {
      media_type: "video",
      attributes: {
        title,
        start_datetime: started.toISOString(),
        ...(spoke.length ? { participants: spoke.map((name) => ({ name: name === UNKNOWN ? "Desconhecido" : name, ...(withTranscript && segments.length ? { speaker_key: key(name) } : {}) })) } : {}),
        ...(withTranscript && segments.length ? { transcript: { language, segments } } : {}),
      },
    }) as Promise<{ id: string; media: { upload: { url: string; headers?: Record<string, string> } } }>;
  const made = await create(true).catch((error) => {
    if (!segments.length || !String(error).includes(" 400 ")) throw error;
    log("grain refused our transcript, sending without it:", String(error));
    return create(false);
  });
  const file = await openAsBlob(OUT);
  const put = await fetch(made.media.upload.url, { method: "PUT", headers: made.media.upload.headers ?? {}, body: file });
  if (!put.ok) throw new Error(`grain upload ${put.status}`);
  for (let i = 0; i < 80; i++) {
    await new Promise((done) => setTimeout(done, 15_000));
    const upload = (await grain("POST", `uploads/${made.id}`, {})) as { status?: string; recording_id?: string | null };
    if (upload.status === "failure") throw new Error("grain refused the file");
    if (upload.recording_id) return { id: upload.recording_id, url: String((await grain("POST", `recordings/${upload.recording_id}`, {})).url ?? "") };
  }
  throw new Error("grain did not finish in 20 minutes");
}

type Line = { name: string; start: number; end: number; text: string };
/** A part of the live audio from the page: webm (opus) in base64, its times and the marks of its time, in ms from
 *  the start of the recording. */
type LivePart = { audio: string; start: number; end: number; marks: [string, number][] };
/** What the live parts gave. `failed`: a part had no transcript, so the end of the call transcribes it all again. */
type Live = { pieces: Piece[]; language: string; words: Record<string, number>; failed: boolean; queue: Promise<void> };

/** One file of audio to the Worker's speech-to-text: its pieces, at `offset` ms from the start of the recording. */
async function speech(job: Job, file: string, offset: number) {
  const res = await fetch(`${job.recorder}/transcribe`, { method: "POST", headers: { authorization: `Bearer ${process.env.RECORDER_SECRET}` }, body: await openAsBlob(file) });
  if (!res.ok) throw new Error(`transcribe ${res.status}`);
  const out = (await res.json()) as { language?: string; segments?: { start: number; end: number; text: string; quiet?: number }[] };
  const pieces: Piece[] = (out.segments ?? []).map((piece) => ({ start: offset + piece.start * 1000, end: offset + piece.end * 1000, text: piece.text, quiet: piece.quiet ?? 0 }));
  return { language: out.language ?? "", pieces };
}

/** One live part: to mp3, to the speech-to-text, named with the part's marks, and its lines to the call's thread
 *  (POST /api/calls/live). The pieces stay for the transcript at the end of the call. */
async function livePart(job: Job, origin: string, part: LivePart, live: Live) {
  if (part.end - part.start < 1000) return;
  try {
    writeFileSync("/tmp/live.webm", Buffer.from(part.audio, "base64"));
    await run("ffmpeg", ["-v", "error", "-y", "-i", "/tmp/live.webm", "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", "/tmp/live.mp3"]);
    const { language, pieces } = await speech(job, "/tmp/live.mp3", part.start);
    if (strayPart(callLanguage(live.words), language, pieces)) return log("stray part dropped:", language, pieces.map((piece) => piece.text).join(" "));
    live.words = countWords(live.words, language, pieces);
    live.language = callLanguage(live.words);
    live.pieces.push(...pieces);
    const turns: Turn[] = [];
    for (const [name, at] of part.marks) addMark(turns, name, at);
    const lines = liveLines(attribute(turns, pieces));
    if (!lines.length) return;
    const res = await fetch(`${origin}/api/calls/live`, { method: "POST", headers: { authorization: `Bearer ${process.env.RECORDER_SECRET}`, "content-type": "application/json" }, body: JSON.stringify({ room: job.room, lines }) });
    if (!res.ok) log("live lines not posted:", res.status);
  } catch (error) {
    live.failed = true;
    log("live part failed:", String(error));
  }
}

/** The call's words with who said them: the audio in parts to the Worker's speech-to-text, then the names from
 *  the page's marks. Any failure: no lines (Grain then transcribes by itself). */
async function transcribe(job: Job, marks: [string, number][], names: string[], live: Live): Promise<{ lines: Line[]; language: string }> {
  if (!job.recorder) return { lines: [], language: "pt" };
  const turns: Turn[] = [];
  for (const [name, at] of marks) addMark(turns, name, at);
  // Each live part was transcribed: the call's transcript is made of them, and the audio is not paid twice.
  if (!live.failed && live.pieces.length) return { lines: attribute(turns, live.pieces, names), language: live.language || "pt" };
  try {
    for (const old of readdirSync("/tmp").filter((file) => file.startsWith("part-"))) rmSync(`/tmp/${old}`);
    await run("ffmpeg", ["-v", "error", "-y", "-i", RAW, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", "-f", "segment", "-segment_time", String(PART_S), "/tmp/part-%04d.mp3"]);
    const parts = readdirSync("/tmp").filter((file) => file.startsWith("part-")).sort();
    const pieces: Piece[] = [];
    let language = "";
    for (const [index, part] of parts.entries()) {
      const out = await speech(job, `/tmp/${part}`, index * PART_S * 1000);
      language ||= out.language;
      pieces.push(...out.pieces);
    }
    return { lines: attribute(turns, pieces, names), language: language || "pt" };
  } catch (error) {
    log("no transcript of ours:", String(error));
    return { lines: [], language: "pt" };
  }
}

/** Tells the chat how the recording ended (POST /api/calls/recorded). Answers the emails of the people who were
 *  in the call (none when the chat did not answer). */
const tell = (origin: string, body: unknown): Promise<string[]> =>
  fetch(`${origin}/api/calls/recorded`, { method: "POST", headers: { authorization: `Bearer ${process.env.RECORDER_SECRET}`, "content-type": "application/json" }, body: JSON.stringify(body) })
    .then(async (res) => {
      log("the room was told:", res.status);
      const out = (await res.json().catch(() => null)) as { emails?: unknown } | null;
      return Array.isArray(out?.emails) ? out.emails.filter((email): email is string => typeof email === "string") : [];
    })
    .catch((error) => {
      log("the room was not told:", String(error));
      return [];
    });

/** The recording goes to the people of the call who have a Grain account: they see it in their Grain. Grain keeps
 *  it in the account of the token too. A failure here leaves the recording where it is (the room has the link). */
async function share(recording: string, emails: string[]) {
  if (!recording || !emails.length) return;
  try {
    const users = ((await grain("POST", "users", {})) as { users?: GrainUser[] }).users ?? [];
    const ids = shareWith(users, emails);
    for (const id of ids) await grain("PUT", `recordings/${recording}/users`, { user_id: id });
    log("shared in Grain with", ids.length, "of", emails.length, "people");
  } catch (error) {
    log("not shared in Grain:", String(error));
  }
}

/** The recording goes to the workspace's playlist "Calls do deco.chat" (made the first time, open to the whole
 *  workspace), so everyone in the workspace sees it. Grain's own "share with workspace" settings do not apply to
 *  uploads, and its API cannot mark a recording as the workspace's: a workspace playlist is what it allows. */
async function toWorkspace(recording: string) {
  if (!recording) return;
  try {
    let playlist = "";
    let cursor: string | null = null;
    // ponytail: 20 pages of playlists at most; with more, a second "Calls do deco.chat" is made.
    for (let page = 0; !playlist && page < 20; page++) {
      const out = (await grain("POST", "playlists", cursor ? { cursor } : {})) as { playlists?: { id: string; title: string }[]; cursor?: string | null };
      playlist = out.playlists?.find((item) => item.title === PLAYLIST)?.id ?? "";
      cursor = out.cursor ?? null;
      if (!cursor) break;
    }
    if (!playlist) {
      const info = (await grain("GET", "token-info")) as { scope?: string; user_id?: string };
      // A personal token owns the playlist itself; a workspace token must name an owner (the token's own user
      // is unknown then): the people the recording is shared with can open it anyway.
      if (info.scope !== "personal") return log("no workspace playlist: the Grain token is not a personal one");
      playlist = String((await grain("POST", "playlists/create", { title: PLAYLIST, share_state: "workspace" })).id ?? "");
      log("made the workspace playlist", playlist);
    }
    await grain("PUT", `playlists/${playlist}/recordings/${recording}`);
    log("in the workspace playlist");
  } catch (error) {
    log("not in the workspace playlist:", String(error));
  }
}

/** The container dies with its files. When the work fails after the call was recorded, the file goes to the
 *  recorder Worker's bucket (POST /save, parts of 50 MB so that no request is large), with the transcript lines.
 *  Answers the folder in the bucket, or "" when nothing was saved. Recover: docs/architecture.md, "The recorder". */
const SAVE_PART = 50_000_000;
async function saveFiles(job: Job, lines: Line[]): Promise<string> {
  if (!job.recorder) return "";
  const file = existsSync(OUT) ? OUT : existsSync(RAW) ? RAW : "";
  if (!file) return "";
  const folder = `call-recovery/${job.room}/${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const send = async (name: string, body: Blob) => {
    const res = await fetch(`${job.recorder}/save?key=${encodeURIComponent(`${folder}/${name}`)}`, { method: "POST", headers: { authorization: `Bearer ${process.env.RECORDER_SECRET}` }, body });
    if (!res.ok) throw new Error(`save ${name} ${res.status}`);
  };
  try {
    const blob = await openAsBlob(file);
    const base = file === OUT ? "call.mp4" : "call.webm";
    for (let i = 0; i * SAVE_PART < blob.size; i++) await send(`${base}.part${String(i).padStart(3, "0")}`, blob.slice(i * SAVE_PART, (i + 1) * SAVE_PART));
    await send("lines.json", new Blob([JSON.stringify({ title: job.title, lines })]));
    log("files saved in", folder);
    return folder;
  } catch (error) {
    log("files not saved:", String(error));
    return "";
  }
}

async function record(job: Job) {
  const origin = new URL(job.joinUrl).origin;
  rmSync(RAW, { force: true });
  const live: Live = { pieces: [], language: "", words: {}, failed: false, queue: Promise.resolve() };
  let kept: Line[] = [];
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || undefined,
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
      // A test against a chat on plain http (local development): the microphone needs a secure page.
      ...(origin.startsWith("http://") ? [`--unsafely-treat-insecure-origin-as-secure=${origin}`] : []),
    ],
  });
  try {
    const context = await browser.newContext({ locale: "pt-BR", viewport: { width: 1280, height: 800 }, permissions: ["microphone"] });
    await context.addInitScript(() => {
      // Every connection the page makes, by its first negotiation.
      // The method has two signatures (one is the old callback form): this wraps the one that the page uses.
      type SetLocal = (this: RTCPeerConnection, description?: RTCLocalSessionDescriptionInit) => Promise<void>;
      const w = window as unknown as { pcs: RTCPeerConnection[] }, proto = RTCPeerConnection.prototype as unknown as { setLocalDescription: SetLocal }, original = proto.setLocalDescription;
      w.pcs = [];
      proto.setLocalDescription = function (description) {
        if (!w.pcs.includes(this)) w.pcs.push(this);
        return original.call(this, description);
      };
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => log("page exception:", String(error).slice(0, 300)));
    page.on("console", (message) => {
      if (message.type() === "error") log("page error:", message.text().slice(0, 300));
    });
    await page.exposeFunction("recorderChunk", (data: string) => appendFileSync(RAW, Buffer.from(data, "base64")));
    // A live part is queued and the page goes on: one part at a time to the speech-to-text, in order.
    await page.exposeFunction("recorderLive", (part: LivePart) => {
      live.queue = live.queue.then(() => livePart(job, origin, part, live));
    });
    await page.goto(job.joinUrl, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(3000);
    if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
    // The page joins by itself (microphone off) while a call is on. No call any more: nothing to record.
    try {
      await page.waitForFunction(() => (window as unknown as { pcs: RTCPeerConnection[] }).pcs.at(-1)?.connectionState === "connected", null, { timeout: 90_000 });
    } catch (error) {
      // What the page shows, to tell "no call any more" from a page that did not load or did not join.
      const seen = await page.evaluate(() => ({ url: location.pathname, pcs: (window as unknown as { pcs: RTCPeerConnection[] }).pcs.map((pc) => pc.connectionState), stage: !!document.querySelector("[data-call-stage]"), bar: !!document.querySelector("[data-call-bar]"), text: document.body.innerText.replace(/\s+/g, " ").slice(0, 300) })).catch(() => null);
      log("did not join the call:", JSON.stringify(seen));
      // People are still in the call (the page shows them) and the recorder is not: the room must know.
      if (seen?.bar || seen?.stage) throw error;
      return;
    }
    const started = new Date(), title = job.title || (await page.title()).replace(/\s*·\s*deco\.chat$/, "") || job.room;
    // The page cuts the live parts with liveCut: it gets the function's text (the tests run the same function).
    await page.evaluate(`window.liveCut = ${liveCut}`);
    await page.evaluate(recordInPage, !!job.recorder);
    log("recording", job.room);
    let alone = 0, seconds = 0;
    // A closed call screen is not "alone": the recorder opens it and counts again. If it stays closed for
    // ALONE_S, the recorder cannot record the call and says so.
    let blind = 0;
    for (; seconds < MAX_S && alone < ALONE_S && blind < ALONE_S; seconds++) {
      await page.waitForTimeout(1000);
      const seen = await humans(page);
      blind = seen === null ? blind + 1 : 0;
      alone = seen === null ? alone : seen ? 0 : alone + 1;
      // "Estamos gravando há 40 minutos", and again every 40 minutes.
      if ((seconds + 1) % NOTICE_S === 0)
        await fetch(`${origin}/api/calls/live`, { method: "POST", headers: { authorization: `Bearer ${process.env.RECORDER_SECRET}`, "content-type": "application/json" }, body: JSON.stringify({ room: job.room, notice: Math.round((seconds + 1) / 60) }) }).catch((error) => log("notice not posted:", String(error)));
    }
    if (blind >= ALONE_S) throw new Error("the call's screen stayed closed: the recorder could not see the call");
    const { names, marks } = await page.evaluate(() => (window as unknown as { recorderStop(): Promise<{ names: string[]; marks: [string, number][] }> }).recorderStop());
    await browser.close();
    await live.queue;
    log("call over after", seconds, "s, people:", names.join(", "));
    // Grain takes 10 seconds or more. The recorder comes when two people are in the call: if it saw nobody, it
    // did not see the call, and the room must know.
    if (!names.length) throw new Error("the recorder saw nobody in the call");
    if (seconds - alone < 12) return log("too short to send");
    // Grain refuses the browser's file as it is (tested 2026-11-24): H.264 main, yuv420p, 30 frames, stereo AAC.
    await run("ffmpeg", ["-v", "error", "-y", "-i", RAW, "-c:v", "libx264", "-preset", "veryfast", "-profile:v", "main", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-ar", "48000", "-ac", "2", "-movflags", "+faststart", OUT]);
    log("mp4", statSync(OUT).size, "bytes");
    const { lines, language } = await transcribe(job, marks, names, live);
    kept = lines;
    log("transcript lines:", lines.length);
    // The title is where the call was (the room and the thread). Grain shows the date, and that it is a call.
    const { id: recording, url } = await toGrain(title, started, names, lines, language);
    log("in Grain:", url);
    const emails = await tell(origin, { room: job.room, url, minutes: (seconds - alone) / 60, people: names, transcript: lines.map((line) => ({ name: line.name === UNKNOWN ? "Desconhecido" : line.name, start: line.start / 1000, text: line.text.slice(0, 4000) })) });
    await share(recording, emails);
    await toWorkspace(recording);
  } catch (error) {
    // The room is told only when people could count on the recording: the recorder was in the call, or they are.
    log("failed:", String(error));
    const saved = await saveFiles(job, kept);
    await tell(origin, { room: job.room, error: `${saved ? `salvo em ${saved} · ` : ""}${String(error)}`.slice(0, 280) });
  } finally {
    await browser.close().catch(() => {});
  }
}

let busy = false;
createServer((request, response) => {
  if (request.method !== "POST" || request.url !== "/record") {
    response.writeHead(request.url === "/health" ? 200 : 404).end("ok");
    return;
  }
  let text = "";
  request.on("data", (part) => (text += part));
  request.on("end", () => {
    if (busy) return void response.writeHead(409).end("busy");
    let job: Job;
    try {
      job = JSON.parse(text);
    } catch {
      return void response.writeHead(400).end("bad request");
    }
    busy = true;
    response.writeHead(202).end("recording");
    // One call for each container: when the work ends, the process ends and the container stops.
    record(job)
      .catch((error) => log("failed:", String(error)))
      .finally(() => process.exit(0));
  });
}).listen(8080, () => log("recorder ready"));

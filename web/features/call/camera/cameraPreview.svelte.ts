import { untrack } from "svelte";
import { asError, createLogger } from "../../../lib/logger";
import type { Blur } from "../blur";
import {
  audioDevices,
  chosenDevice,
  storedDevice,
  storeDevice,
  SYSTEM_DEVICE,
  type AudioDevice,
} from "../devices";
import { CAM_CAPTURE } from "../session";
import type { Translate } from "../../../lib/translate";
import { watchPicture, type Picture } from "./cameraPicture";

const log = createLogger("call");

// The level the person chose last, for the next time they turn the camera on in this tab.
let lastLevel: Blur = "none";

const stopTracks = (camera: MediaStream) =>
  camera.getTracks().forEach((track) => track.stop());

/** What the preview asks of its dialog. */
type CameraHost = {
  open: boolean;
  /** The stream to send, and what stops it (the camera, and the blur when it is on). */
  confirm(stream: MediaStream, stop: () => void): void;
  problem(text: string): void;
  t: Translate;
};

/** My camera before it goes to the call: on while the dialog is open, with the blur that I chose. What is not confirmed
 *  is turned off: when another camera takes its place, when the dialog closes, and when the dialog goes away. */
export function createCameraPreview(host: CameraHost) {
  let raw = $state.raw<MediaStream | null>(null);
  let blurred = $state.raw<{ stream: MediaStream; stop(): void } | null>(null);
  let level = $state.raw<Blur>(lastLevel);
  let loading = $state.raw(false);
  // The cameras of this machine (their names come after the browser allowed one) and the one in use.
  let cameras = $state.raw<AudioDevice[]>([]);
  let camera = $state.raw(storedDevice("videoinput"));
  let picture = $state.raw<Picture>("fine");
  // Each request of a camera has a number. An answer to an old one (the dialog closed, or another camera was chosen,
  // while the browser asked for the permission) is turned off when it comes.
  let turn = 0;
  // What is on and mine to turn off. Not `raw` and `blurred`: the cleanup of an effect reads the value that a signal
  // had before the change, so a confirmed camera would go off in the call.
  let turnOff = () => {};
  const shown = $derived(level !== "none" && blurred ? blurred.stream : raw);

  function release() {
    turn++;
    turnOff();
    turnOff = () => {};
    raw = blurred = null;
    loading = false;
  }
  async function start() {
    const mine = ++turn;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video:
          camera === SYSTEM_DEVICE
            ? CAM_CAPTURE
            : { ...CAM_CAPTURE, deviceId: { ideal: camera } },
      });
    } catch {
      if (mine !== turn) return;
      // No camera: nothing to preview, so the dialog closes and the call says why.
      host.problem(host.t("Sem acesso à câmera."));
      host.open = false;
      return;
    }
    if (mine !== turn) return stopTracks(stream);
    raw = stream;
    turnOff = () => stopTracks(stream);
    const list = await navigator.mediaDevices
      .enumerateDevices()
      .catch(() => []);
    if (mine !== turn) return;
    cameras = audioDevices(list, "videoinput");
    // The browser gave another camera than the one stored (it is not plugged in): show the one in use.
    const using = stream.getVideoTracks()[0]?.getSettings().deviceId ?? "";
    camera = chosenDevice(cameras, using);
    if (level !== "none") await pick(level);
  }
  async function pick(next: Blur) {
    level = next;
    if (next === "none" || blurred || !raw || loading) return;
    loading = true;
    const source = raw;
    try {
      const { blurCamera } = await import("../blur");
      const made = await blurCamera(source, () => level);
      // This camera was turned off meanwhile: its blur goes too.
      if (raw !== source) return made.stop();
      blurred = made;
      turnOff = () => {
        made.stop();
        stopTracks(source);
      };
    } catch (error) {
      if (raw !== source) return;
      log.error("camera blur failed", { error: asError(error) });
      host.problem(host.t("Desfoque indisponível neste navegador."));
      level = "none";
    }
    loading = false;
  }
  // It depends on `open` alone. `start` reads and writes the camera in use: tracked, it ran again when the browser
  // said which one it gave, and the first stream stayed on with nobody to turn it off.
  $effect(() => {
    if (!host.open) return;
    untrack(() => void start());
    return release;
  });

  return {
    /** The picture that the others will get. */
    get shown() {
      return shown;
    },
    get loading() {
      return loading;
    },
    /** The camera is on. */
    get on() {
      return !!raw;
    },
    /** The name of the camera that is on, as the browser gives it. */
    get name() {
      return raw?.getVideoTracks()[0]?.label ?? "";
    },
    /** What is wrong with the camera's picture, if something is. */
    get picture() {
      return picture;
    },
    /** The `<video>` of the preview: it is looked at while a camera is on, and again from the start with another one. */
    watch: (video: HTMLVideoElement) =>
      raw
        ? watchPicture(video, raw, (now) => {
            picture = now;
          })
        : undefined,
    get cameras() {
      return cameras;
    },
    get camera() {
      return camera;
    },
    get level() {
      return level;
    },
    pick: (next: Blur) => void pick(next),
    /** Another camera: the preview starts again with it, and it stays for the next calls on this device. */
    async choose(id: string) {
      if (id === camera) return;
      camera = id;
      storeDevice("videoinput", id);
      release();
      await start();
    },
    confirm() {
      if (!shown || !raw) return;
      lastLevel = level;
      const confirmed = raw,
        effect = level === "none" ? null : blurred;
      if (!effect) blurred?.stop();
      host.confirm(shown, () => {
        effect?.stop();
        stopTracks(confirmed);
      });
      // Handed over to the call: closing the dialog must not stop it.
      turnOff = () => {};
      raw = blurred = null;
      host.open = false;
    },
  };
}
export type CameraPreview = ReturnType<typeof createCameraPreview>;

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

const log = createLogger("call");

// The level the person chose last, for the next time they turn the camera on in this tab.
let lastLevel: Blur = "none";

const stopTracks = (camera: MediaStream | null) =>
  camera?.getTracks().forEach((track) => track.stop());

/** What the preview asks of its dialog. */
type CameraHost = {
  open: boolean;
  /** The stream to send, and what stops it (the camera, and the blur when it is on). */
  confirm(stream: MediaStream, stop: () => void): void;
  problem(text: string): void;
  t: Translate;
};

/** My camera before it goes to the call: on while the dialog is open, with the blur that I chose. What is not confirmed
 *  is turned off when the dialog closes. */
export function createCameraPreview(host: CameraHost) {
  let raw = $state.raw<MediaStream | null>(null);
  let blurred = $state.raw<{ stream: MediaStream; stop(): void } | null>(null);
  let level = $state.raw<Blur>(lastLevel);
  let loading = $state.raw(false);
  // The cameras of this machine (their names come after the browser allowed one) and the one in use.
  let cameras = $state.raw<AudioDevice[]>([]);
  let camera = $state.raw(storedDevice("videoinput"));
  const shown = $derived(level !== "none" && blurred ? blurred.stream : raw);

  function release() {
    blurred?.stop();
    stopTracks(raw);
    raw = blurred = null;
    loading = false;
  }
  async function start() {
    try {
      raw = await navigator.mediaDevices.getUserMedia({
        video:
          camera === SYSTEM_DEVICE
            ? CAM_CAPTURE
            : { ...CAM_CAPTURE, deviceId: { ideal: camera } },
      });
    } catch {
      // No camera: nothing to preview, so the dialog closes and the call says why.
      host.problem(host.t("Sem acesso à câmera."));
      host.open = false;
      return;
    }
    if (!host.open) return release();
    cameras = audioDevices(
      await navigator.mediaDevices.enumerateDevices().catch(() => []),
      "videoinput",
    );
    // The browser gave another camera than the one stored (it is not plugged in): show the one in use.
    const using = raw.getVideoTracks()[0]?.getSettings().deviceId ?? "";
    camera = chosenDevice(cameras, using);
    if (level !== "none") await pick(level);
  }
  async function pick(next: Blur) {
    level = next;
    if (next === "none" || blurred || !raw || loading) return;
    loading = true;
    try {
      const { blurCamera } = await import("../blur");
      const made = await blurCamera(raw, () => level);
      if (host.open && raw) blurred = made;
      else made.stop();
    } catch (error) {
      log.error("camera blur failed", { error: asError(error) });
      host.problem(host.t("Desfoque indisponível neste navegador."));
      level = "none";
    }
    loading = false;
  }
  $effect(() => {
    if (host.open) void start();
    else release();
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
      raw = blurred = null;
      host.open = false;
    },
  };
}
export type CameraPreview = ReturnType<typeof createCameraPreview>;

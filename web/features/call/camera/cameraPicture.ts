import type { Translate } from "../../../lib/translate";
import type { Blur } from "../blur";

/** What is wrong with my camera's picture, if something is: nearly all black (a cover, no light), no new frames (frozen,
 *  or a picture that does not change), or a camera that ended (unplugged, or turned off by the computer). */
export type Picture = "fine" | "dark" | "still" | "stopped";

/** One look at the camera: what it does, and the light of its last frame (0 to 255; none before the first). */
export type Look = {
  camera: "sends" | "silent" | "ended";
  light: number | undefined;
};

/** Under this light a picture is nearly all black: a closed cover still gives some grey noise. */
const DARK = 32;
/** A dark picture needs this light to be good again, so that the warning does not come and go near the limit. */
const LIGHT_AGAIN = 40;
/** This many looks in a row change the answer: a camera starts black, and a hand can pass before it. */
const LOOKS = 3;
const LOOK_MS = 1000;
/** A slow machine can give a blurred picture only once in some seconds: it stands still after this many looks with no new
 *  frame, and not after one. */
const SLOW_LOOKS = 3;
/** A camera that gave this many frames from one look to the next sends all the time, so its silence is a fault. One that
 *  never did can be a still picture, which sends a frame only when it changes. */
const STEADY_FRAMES = 5;

export function createPictureJudge() {
  let now: Picture = "fine",
    next: Picture = "fine",
    times = 0;
  function see({ camera, light }: Look): Picture {
    if (camera === "ended") return "stopped";
    if (camera === "silent") return "still";
    if (light === undefined) return now;
    return light < (now === "dark" ? LIGHT_AGAIN : DARK) ? "dark" : "fine";
  }
  /** With no look (a hidden tab), the looks in a row start again. */
  return (look: Look | undefined): Picture => {
    if (!look) {
      times = 0;
      return now;
    }
    const seen = see(look);
    times = seen === next ? times + 1 : 1;
    next = seen;
    if (times >= LOOKS) now = next;
    return now;
  };
}

/** The light of the bright part of a small picture (RGBA), from 0 to 255, as the eye weighs the colors: its third
 *  brightest point. Not the mean: a face that you see well in a dark room has a low mean. Not the brightest: one point can
 *  be a lamp at the edge of a cover. */
export function brightPart(pixels: ArrayLike<number>): number {
  const lights: number[] = [];
  for (let at = 0; at < pixels.length; at += 4)
    lights.push(
      0.2126 * pixels[at]! +
        0.7152 * pixels[at + 1]! +
        0.0722 * pixels[at + 2]!,
    );
  lights.sort((a, b) => b - a);
  return lights[Math.min(2, lights.length - 1)] ?? 0;
}

/** Tells a picture that stands still: no new frame in `looks` looks in a row. A person who does not move still gives new
 *  frames. `frames` is how many came until now, or undefined when they say nothing (a hidden tab, a paused video, a
 *  browser that does not count them): the next look only starts the count again. A count at 0 also says nothing. */
export function createStillness() {
  let last: number | undefined,
    times = 0;
  return (frames: number | undefined, looks = 1): boolean => {
    times = frames && frames === last ? times + 1 : 0;
    last = frames;
    return times >= looks;
  };
}

/** Counts the frames that a video shows from now on. `first`: also the one that is already there. */
function countFrames(video: HTMLVideoElement, first: boolean) {
  if (!("requestVideoFrameCallback" in video)) {
    const old = video as HTMLVideoElement;
    return {
      // Firefox before 132.
      shown: (): number | undefined =>
        old.getVideoPlaybackQuality?.().totalVideoFrames,
      stop: () => {},
    };
  }
  let shown = first && video.readyState >= video.HAVE_CURRENT_DATA ? 1 : 0;
  const next = () => {
    shown++;
    request = video.requestVideoFrameCallback(next);
  };
  let request = video.requestVideoFrameCallback(next);
  return {
    shown: (): number | undefined => shown,
    stop: () => video.cancelVideoFrameCallback(request),
  };
}
/** Looks at the frames of a video. Another stream in it starts the count again: its first frame can take long. */
function watchFrames() {
  const still = createStillness();
  let last: number | undefined;
  let source: MediaProvider | null = null,
    frames: ReturnType<typeof countFrames> | undefined;
  const stop = () => {
    frames?.stop();
    frames = undefined;
    source = null;
    last = undefined;
  };
  return {
    /** Does it stand still, and how many frames came since the look before. */
    look(
      video: HTMLVideoElement,
      { looks = 1, first = false } = {},
    ): { still: boolean; came: number } {
      if (!frames || video.srcObject !== source) {
        stop();
        source = video.srcObject;
        frames = countFrames(video, first);
      }
      const shown = video.paused ? undefined : frames.shown(),
        came = (shown ?? 0) - (last ?? shown ?? 0);
      last = shown;
      return { still: still(shown, looks), came };
    },
    /** A look that says nothing. */
    pass() {
      last = undefined;
      still(undefined);
    },
    stop,
  };
}

/** Looks at my camera once a second, on this device only, and tells each change. `video` shows the picture; `camera` is
 *  the camera itself (with the blur on, the picture is another stream). Returns what stops it. */
export function watchPicture(
  video: HTMLVideoElement,
  camera: MediaStream,
  tell: (picture: Picture) => void,
): () => void {
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 9;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const judge = createPictureJudge(),
    preview = watchFrames(),
    source = watchFrames();
  // With the blur on, the preview has another stream than the camera, and each of the two can freeze alone: the blur
  // draws the last frame of a frozen camera again and again, and a blur that failed stops while the camera goes on.
  let alone: HTMLVideoElement | undefined;
  const closeAlone = () => {
    source.stop();
    if (alone) alone.srcObject = null;
    alone = undefined;
  };
  /** The camera without the blur, in a video that nobody sees. */
  function openAlone() {
    if (alone) return alone;
    alone = document.createElement("video");
    alone.muted = alone.playsInline = true;
    alone.srcObject = camera;
    // Refused: it stays paused, and a paused video says nothing.
    alone.play().catch(() => {});
    return alone;
  }
  // What this camera did until now: it gave a picture, and it sent frames all the time.
  let pictured = false,
    steady = false;
  /** What the camera does now, from the track and the frames of its two videos. */
  function state(): Look["camera"] {
    const blurred = video.srcObject !== camera;
    if (!blurred) closeAlone();
    const shown = preview.look(
        video,
        // The blur stopped before the first look at it: its one picture counts. For the camera itself one picture says
        // nothing, because a still picture also has one.
        blurred ? { looks: SLOW_LOOKS, first: true } : undefined,
      ),
      own = blurred ? openAlone() : video,
      raw = blurred ? source.look(own) : shown;
    if (raw.came >= STEADY_FRAMES) steady = true;
    if (video.readyState >= video.HAVE_CURRENT_DATA) pictured = true;
    const track = camera.getVideoTracks()[0];
    if (track?.readyState !== "live") return "ended";
    if (!pictured) return video.paused ? "sends" : "silent";
    if (blurred && shown.still) return "silent";
    // A camera that froze before the blur came gives the new video no picture at all.
    const empty = !own.paused && own.readyState < own.HAVE_CURRENT_DATA;
    return steady && (track.muted || raw.still || empty) ? "silent" : "sends";
  }
  const look = () => {
    // Nobody sees the preview, and the browser draws no frames in it.
    if (document.hidden) {
      preview.pass();
      source.pass();
      judge(undefined);
      return;
    }
    const now = state();
    let light: number | undefined;
    if (context && video.readyState >= video.HAVE_CURRENT_DATA) {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      light = brightPart(
        context.getImageData(0, 0, canvas.width, canvas.height).data,
      );
    }
    tell(judge({ camera: now, light }));
  };
  tell("fine");
  // The frames count from now, so that a camera that freezes in its first second is seen.
  if (!document.hidden) preview.look(video);
  const timer = setInterval(look, LOOK_MS);
  return () => {
    clearInterval(timer);
    preview.stop();
    closeAlone();
  };
}

/** What to say over the picture when something is wrong with it, for everybody who looks at the preview. */
export function cameraWarning(
  picture: Picture,
  t: Translate,
): string | undefined {
  if (picture === "stopped") return t("A câmera parou de enviar imagem.");
  // True for a camera that froze, and for one that shows a picture that does not change: from here they are the same.
  if (picture === "still") return t("Nenhuma imagem nova da câmera.");
  if (picture === "dark")
    return t("Imagem quase toda preta. Veja se a câmera está tampada.");
}

/** My camera before it goes to the call, in words: what a person who does not see the preview needs to know. */
export function cameraSays(
  camera: {
    on: boolean;
    /** The camera's name, as the browser gives it. */
    name: string;
    picture: Picture;
    level: Blur;
    /** The blur is being prepared. */
    loading: boolean;
  },
  t: Translate,
): string {
  if (!camera.on) return t("Ligando a câmera…");
  const warning = cameraWarning(camera.picture, t);
  if (warning && camera.picture === "stopped") return warning;
  const says = [
    camera.name
      ? t("Câmera ligada: {name}.", { name: camera.name })
      : t("Câmera ligada."),
  ];
  if (warning) says.push(warning);
  if (camera.loading) says.push(t("Preparando o desfoque…"));
  else if (camera.level === "light") says.push(t("Fundo com desfoque leve."));
  else if (camera.level === "strong") says.push(t("Fundo com desfoque forte."));
  return says.join(" ");
}

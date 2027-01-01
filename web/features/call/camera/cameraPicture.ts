import type { Translate } from "../../../lib/translate";
import type { Blur } from "../blur";

/** What is wrong with my camera's picture, if something is: nearly all black (a cover, no light), or no new frames
 *  (unplugged, or turned off by the computer). */
export type Picture = "fine" | "dark" | "stopped";

/** One look at the camera: does it send frames, and the mean light of the last one (0 to 255; none before the first). */
export type Look = { sends: boolean; light: number | undefined };

/** Under this mean light a picture is nearly all black. A closed cover still gives some noise. */
const DARK = 12;
/** This many looks in a row change the answer: a camera starts black, and a hand can pass before it. */
const LOOKS = 3;
const LOOK_MS = 1000;

export function createPictureJudge() {
  let now: Picture = "fine",
    next: Picture = "fine",
    times = 0;
  return ({ sends, light }: Look): Picture => {
    const seen =
      light === undefined && sends
        ? now
        : !sends
          ? "stopped"
          : light! < DARK
            ? "dark"
            : "fine";
    times = seen === next ? times + 1 : 1;
    next = seen;
    if (times >= LOOKS) now = next;
    return now;
  };
}

/** The mean light of a frame's pixels (RGBA), from 0 to 255, as the eye weighs the colors. */
export function meanLight(pixels: ArrayLike<number>): number {
  let sum = 0;
  for (let at = 0; at < pixels.length; at += 4)
    sum +=
      0.2126 * pixels[at]! +
      0.7152 * pixels[at + 1]! +
      0.0722 * pixels[at + 2]!;
  return pixels.length ? sum / (pixels.length / 4) : 0;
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
  const judge = createPictureJudge();
  const look = () => {
    const track = camera.getVideoTracks()[0];
    let light: number | undefined;
    if (context && video.readyState >= video.HAVE_CURRENT_DATA) {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      light = meanLight(
        context.getImageData(0, 0, canvas.width, canvas.height).data,
      );
    }
    tell(judge({ sends: track?.readyState === "live" && !track.muted, light }));
  };
  tell("fine");
  const timer = setInterval(look, LOOK_MS);
  return () => clearInterval(timer);
}

/** What to say over the picture when something is wrong with it, for everybody who looks at the preview. */
export function cameraWarning(
  picture: Picture,
  t: Translate,
): string | undefined {
  if (picture === "stopped") return t("A câmera parou de enviar imagem.");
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

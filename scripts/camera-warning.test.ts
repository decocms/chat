/** My camera's preview in words (web/features/call): when the picture is dark or stopped, and what the person hears. */
import { expect, test } from "bun:test";
import {
  cameraSays,
  cameraWarning,
  createPictureJudge,
  createStillness,
  meanLight,
} from "../web/features/call/camera/cameraPicture";
import { descriptionTrack } from "../web/features/call/camera/descriptionTrack";

const t = (text: string, vars: Record<string, string | number> = {}) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key]));
const on = {
  on: true,
  name: "FaceTime HD",
  picture: "fine",
  level: "none",
  loading: false,
} as const;

test("a picture is dark after three dark looks in a row, and fine again after three with light", () => {
  const judge = createPictureJudge();
  const looks = (...lights: (number | undefined)[]) =>
    lights.map((light) => judge({ sends: true, light }));
  expect(looks(2, 2)).toEqual(["fine", "fine"]);
  // A hand before the camera.
  expect(looks(90, 2, 2, 90)).toEqual(["fine", "fine", "fine", "fine"]);
  expect(looks(2, 2, 2)).toEqual(["fine", "fine", "dark"]);
  expect(looks(90, 90, 90)).toEqual(["dark", "dark", "fine"]);
});

test("no frame yet says nothing about the picture", () => {
  const judge = createPictureJudge();
  for (let at = 0; at < 5; at++)
    expect(judge({ sends: true, light: undefined })).toBe("fine");
});

test("a camera that sends no frames is stopped, also when its last frame had light", () => {
  const judge = createPictureJudge();
  const look = { sends: false, light: 120 };
  expect([judge(look), judge(look), judge(look)]).toEqual([
    "fine",
    "fine",
    "stopped",
  ]);
});

test("a camera that is on but gives no new frame is frozen", () => {
  const still = createStillness(),
    looks = (...frames: (number | undefined)[]) => frames.map(still);
  // A person who does not move: the picture is the same, the frames are new. Also one frame a second.
  expect(looks(24, 48, 49, 50)).toEqual([false, false, false, false]);
  expect(looks(50, 50, 51)).toEqual([true, true, false]);
  // A hidden tab or a paused video says nothing, and the look after it only starts again.
  expect(looks(undefined, undefined, 51, 60)).toEqual(Array(4).fill(false));
  // Another video (the blur): its count starts again.
  expect(looks(3, 20)).toEqual([false, false]);
  // A browser that never counts.
  expect(createStillness()(0)).toBe(false);
  expect([0, 0, 0].map(createStillness())).toEqual([false, false, false]);
});

test("the light of a frame", () => {
  expect(meanLight([0, 0, 0, 255, 0, 0, 0, 255])).toBe(0);
  expect(meanLight([255, 255, 255, 255, 0, 0, 0, 255])).toBeCloseTo(127.5);
  expect(meanLight([])).toBe(0);
});

test("what the person hears, in each state", () => {
  expect(cameraSays({ ...on, on: false }, t)).toBe("Ligando a câmera…");
  expect(cameraSays(on, t)).toBe("Câmera ligada: FaceTime HD.");
  expect(cameraSays({ ...on, name: "" }, t)).toBe("Câmera ligada.");
  expect(cameraSays({ ...on, level: "strong", loading: true }, t)).toBe(
    "Câmera ligada: FaceTime HD. Preparando o desfoque…",
  );
  expect(cameraSays({ ...on, level: "light", picture: "dark" }, t)).toBe(
    "Câmera ligada: FaceTime HD. Imagem quase toda preta. Veja se a câmera está tampada. Fundo com desfoque leve.",
  );
  expect(cameraSays({ ...on, picture: "stopped" }, t)).toBe(
    "A câmera parou de enviar imagem.",
  );
});

test("a warning for everybody only when something is wrong", () => {
  expect(cameraWarning("fine", t)).toBeUndefined();
  expect(cameraWarning("dark", t)).toBe(
    "Imagem quase toda preta. Veja se a câmera está tampada.",
  );
  expect(cameraWarning("stopped", t)).toBe("A câmera parou de enviar imagem.");
});

test("the description is a WebVTT file with the same words, also with marks in a camera's name", () => {
  const file = decodeURIComponent(
    descriptionTrack("Câmera ligada: A <b> & C --> D.\n\nFim.").split(",")[1]!,
  );
  expect(file).toBe(
    "WEBVTT\n\n00:00.000 --> 99:59:59.000\nCâmera ligada: A &lt;b&gt; &amp; C --&gt; D. Fim.\n",
  );
});

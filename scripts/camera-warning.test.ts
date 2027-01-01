/** My camera's preview in words (web/features/call): when the picture is dark or stopped, and what the person hears. */
import { expect, jest, test } from "bun:test";
import {
  cameraSays,
  cameraWarning,
  createPictureJudge,
  createStillness,
  meanLight,
  watchPicture,
  type Picture,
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
    looks = (...frames: (number | undefined)[]) =>
      frames.map((one) => still(one));
  // A person who does not move: the picture is the same, the frames are new. Also one frame a second.
  expect(looks(24, 48, 49, 50)).toEqual([false, false, false, false]);
  expect(looks(50, 50, 51)).toEqual([true, true, false]);
  // A hidden tab or a paused video says nothing, and the look after it only starts again.
  expect(looks(undefined, undefined, 51, 60)).toEqual(Array(4).fill(false));
  // Another video (the blur): its count starts again.
  expect(looks(3, 20)).toEqual([false, false]);
  // A browser that never counts.
  expect(createStillness()(0)).toBe(false);
  expect(looks(0, 0, 0)).toEqual([false, false, false]);
});

test("a slow picture stands still only after more looks", () => {
  const still = createStillness(),
    looks = (...frames: number[]) => frames.map((one) => still(one, 3));
  expect(looks(1, 1, 1, 2, 2, 2, 3)).toEqual(Array(7).fill(false));
  expect(looks(3, 3, 3, 3, 4)).toEqual([false, false, true, true, false]);
});

/** `watchPicture` with videos of the test: `seconds` passes time, and `rate` is the frames in each second of the preview
 *  and of the camera (a fraction: one frame in some seconds). */
function watched(blurred: boolean) {
  class Video {
    static all: Video[] = [];
    HAVE_CURRENT_DATA = 2;
    readyState = 2;
    paused = false;
    muted = false;
    playsInline = false;
    srcObject: unknown = null;
    private waiting = new Map<number, () => void>();
    private id = 0;
    constructor() {
      Video.all.push(this);
    }
    play = async () => {};
    requestVideoFrameCallback(run: () => void) {
      this.waiting.set(++this.id, run);
      return this.id;
    }
    cancelVideoFrameCallback = (id: number) => void this.waiting.delete(id);
    frame() {
      const now = [...this.waiting.values()];
      this.waiting.clear();
      for (const run of now) run();
    }
    get counted() {
      return this.waiting.size;
    }
  }
  const page = globalThis as unknown as { document?: unknown },
    before = page.document,
    fake = {
      hidden: false,
      createElement: (name: string) =>
        name === "video"
          ? new Video()
          : {
              getContext: () => ({
                drawImage() {},
                // A bright picture.
                getImageData: () => ({ data: [150, 150, 150, 255] }),
              }),
            },
    };
  page.document = fake;
  jest.useFakeTimers();
  const track = { readyState: "live", muted: false },
    camera = { getVideoTracks: () => [track] },
    preview = new Video();
  preview.srcObject = blurred ? {} : camera;
  const told: Picture[] = [],
    stop = watchPicture(
      preview as unknown as HTMLVideoElement,
      camera as unknown as MediaStream,
      (now) => void (told.at(-1) === now || told.push(now)),
    );
  let clock = 0;
  return {
    fake,
    track,
    preview,
    told,
    camera,
    videos: Video.all,
    seconds(count: number, rate: { preview: number; camera: number }) {
      for (let tick = 0; tick < count * 10; tick++) {
        clock++;
        const due = (perSecond: number) =>
          Math.floor((clock * perSecond) / 10) >
          Math.floor(((clock - 1) * perSecond) / 10);
        if (due(rate.preview)) preview.frame();
        if (due(rate.camera))
          for (const one of Video.all) if (one !== preview) one.frame();
        jest.advanceTimersByTime(100);
      }
      return told.at(-1);
    },
    close() {
      stop();
      jest.useRealTimers();
      page.document = before;
    },
  };
}
const ON = { preview: 10, camera: 10 };
test("with no blur: a frozen camera, and a stopped track", () => {
  const look = watched(false);
  try {
    expect(look.seconds(10, ON)).toBe("fine");
    expect(look.seconds(5, { preview: 0, camera: 0 })).toBe("stopped");
    expect(look.seconds(5, ON)).toBe("fine");
    look.track.readyState = "ended";
    expect(look.seconds(5, ON)).toBe("stopped");
    expect(look.videos).toHaveLength(1);
  } finally {
    look.close();
  }
});
test("with the blur on, each of the two that freezes alone is told", () => {
  const look = watched(true);
  try {
    expect(look.seconds(10, ON)).toBe("fine");
    // The camera goes on, and the picture that the others get stays on its last bright frame.
    expect(look.seconds(7, { preview: 0, camera: 24 })).toBe("stopped");
    expect(look.seconds(5, ON)).toBe("fine");
    // The camera froze, and the blur draws its last frame again and again.
    expect(look.seconds(5, { preview: 24, camera: 0 })).toBe("stopped");
    expect(look.seconds(5, ON)).toBe("fine");
  } finally {
    look.close();
  }
  expect(look.videos.map((one) => one.counted)).toEqual([0, 0]);
  expect(look.videos[1]!.srcObject).toBeNull();
});
test("a machine that blurs slowly is not frozen", () => {
  for (const rate of [2, 1, 1 / 2, 1 / 3, 1 / 4]) {
    const look = watched(true);
    try {
      look.seconds(60, { preview: rate, camera: 24 });
      expect([rate, look.told]).toEqual([rate, ["fine"]]);
    } finally {
      look.close();
    }
  }
});
test("no false alarm: a hidden tab, a paused video, and a blur whose first frame is late", () => {
  const look = watched(false),
    none = { preview: 0, camera: 0 };
  try {
    look.seconds(3, ON);
    look.fake.hidden = true;
    look.seconds(20, none);
    look.fake.hidden = false;
    look.seconds(3, ON);
    look.preview.paused = true;
    look.seconds(20, none);
    look.preview.paused = false;
    look.seconds(3, ON);
    look.preview.srcObject = {};
    look.seconds(20, { preview: 0, camera: 10 });
    look.seconds(3, ON);
    look.preview.srcObject = look.camera;
    look.seconds(3, ON);
    expect(look.told).toEqual(["fine"]);
  } finally {
    look.close();
  }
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

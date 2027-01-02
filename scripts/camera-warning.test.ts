/** My camera's preview in words (web/features/call): when the picture is dark or stopped, and what the person hears. */
import { expect, jest, test } from "bun:test";
import {
  cameraSays,
  brightPart,
  cameraWarning,
  createPictureJudge,
  createStillness,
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
    lights.map((light) => judge({ camera: "sends", light }));
  expect(looks(2, 2)).toEqual(["fine", "fine"]);
  // A hand before the camera.
  expect(looks(90, 2, 2, 90)).toEqual(["fine", "fine", "fine", "fine"]);
  expect(looks(2, 2, 2)).toEqual(["fine", "fine", "dark"]);
  expect(looks(90, 90, 90)).toEqual(["dark", "dark", "fine"]);
});

test("looks before and after a hidden tab are not in a row", () => {
  const judge = createPictureJudge(),
    dark = { camera: "sends", light: 2 } as const;
  expect(
    [dark, dark, undefined, dark, dark, dark].map((look) => judge(look)),
  ).toEqual(["fine", "fine", "fine", "fine", "fine", "dark"]);
});

test("no frame yet says nothing about the picture", () => {
  const judge = createPictureJudge();
  for (let at = 0; at < 5; at++)
    expect(judge({ camera: "sends", light: undefined })).toBe("fine");
});

test("a camera that sends no frames is stopped, also when its last frame had light", () => {
  const judge = createPictureJudge();
  const look = { camera: "ended", light: 120 } as const;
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
    readyState = 0;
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
      this.readyState = 2;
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
  preview.readyState = 2;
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
const NONE = { preview: 0, camera: 0 };
test("with no blur: a frozen camera, and a stopped track", () => {
  const look = watched(false);
  try {
    expect(look.seconds(10, ON)).toBe("fine");
    expect(look.seconds(5, NONE)).toBe("still");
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
    expect(look.seconds(7, { preview: 0, camera: 24 })).toBe("still");
    expect(look.seconds(5, ON)).toBe("fine");
    // The camera froze, and the blur draws its last frame again and again.
    expect(look.seconds(5, { preview: 24, camera: 0 })).toBe("still");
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
const running = (
  blurred: boolean,
  run: (look: ReturnType<typeof watched>) => void,
) => {
  const look = watched(blurred);
  try {
    run(look);
  } finally {
    look.close();
  }
};
test("a picture that does not change sends few frames: its silence is no fault", () => {
  // One frame at the start, and Chrome then says that the track is muted.
  running(false, (look) => {
    look.seconds(0.1, ON);
    look.track.muted = true;
    look.seconds(30, NONE);
    expect(look.told).toEqual(["fine"]);
  });
  // Slides: a frame now and then, also behind the blur, which goes on.
  running(false, (look) => {
    look.seconds(60, { preview: 1 / 7, camera: 1 / 7 });
    look.preview.srcObject = {};
    look.seconds(60, { preview: 24, camera: 1 / 7 });
    expect(look.told).toEqual(["fine"]);
  });
});
test("a camera that sent frames all the time and is then silent", () => {
  running(false, (look) => {
    look.seconds(5, ON);
    look.track.muted = true;
    expect(look.seconds(5, NONE)).toBe("still");
    look.track.muted = false;
    expect(look.seconds(5, ON)).toBe("fine");
  });
  // In its first second, before the first look.
  running(false, (look) => {
    look.seconds(0.7, ON);
    expect(look.seconds(6, NONE)).toBe("still");
  });
  // Frozen, and then the blur comes: it draws the last frame again and again.
  running(false, (look) => {
    look.seconds(5, ON);
    look.seconds(6, NONE);
    look.preview.srcObject = {};
    expect(look.seconds(20, { preview: 24, camera: 0 })).toBe("still");
  });
});
test("a camera that never gave a picture", () => {
  running(false, (look) => {
    look.preview.readyState = 0;
    expect(look.seconds(5, NONE)).toBe("still");
    look.preview.readyState = 2;
    expect(look.seconds(5, ON)).toBe("fine");
  });
});
test("a blur that stops in its first second, before a look at it", () => {
  running(false, (look) => {
    look.seconds(5, ON);
    look.preview.srcObject = {};
    look.seconds(0.5, ON);
    expect(look.seconds(8, { preview: 0, camera: 24 })).toBe("still");
  });
});

test("no false alarm: a hidden tab, a paused video, and a blur whose first frame is late", () => {
  const look = watched(false);
  try {
    look.seconds(3, ON);
    look.fake.hidden = true;
    look.seconds(20, NONE);
    look.fake.hidden = false;
    look.seconds(3, ON);
    look.preview.paused = true;
    look.seconds(20, NONE);
    look.preview.paused = false;
    look.seconds(3, ON);
    look.preview.srcObject = {};
    look.preview.readyState = 0;
    look.seconds(20, { preview: 0, camera: 10 });
    look.preview.readyState = 2;
    look.seconds(3, ON);
    look.preview.srcObject = look.camera;
    look.seconds(3, ON);
    expect(look.told).toEqual(["fine"]);
  } finally {
    look.close();
  }
});

/** A small picture of 144 points: `part` of them has the light `face`, and the others `room`. */
const picture = (room: number, face = room, part = 0) =>
  Array.from({ length: 144 }, (_, at) => {
    const light = at < part ? face : room;
    return [light, light, light, 255];
  }).flat();
test("the light of a picture is that of its bright part", () => {
  expect(brightPart(picture(0))).toBe(0);
  expect(brightPart(picture(255))).toBeCloseTo(255);
  expect(brightPart([])).toBe(0);
  // A face in a dark room: the mean is under 12.
  expect(brightPart(picture(3, 120, 10))).toBeCloseTo(120);
  // A lamp at the edge of a cover.
  expect(brightPart(picture(3, 255, 2))).toBeCloseTo(3);
});
test("a face in a dark room is not black, and a cover with grey noise is", () => {
  const answer = (pixels: number[]) => {
    const judge = createPictureJudge(),
      look = { camera: "sends", light: brightPart(pixels) } as const;
    return [judge(look), judge(look), judge(look)].at(-1);
  };
  expect(answer(picture(3, 120, 10))).toBe("fine");
  expect(answer(picture(16, 26, 70))).toBe("dark");
});
test("near the limit the warning does not come and go", () => {
  const judge = createPictureJudge(),
    told: Picture[] = [];
  for (let at = 0; at < 600; at++) {
    // Around 32, some looks on each side.
    const now = judge({ camera: "sends", light: at % 8 < 4 ? 30 : 34 });
    if (now !== told.at(-1)) told.push(now);
  }
  expect(told).toEqual(["fine", "dark"]);
  for (let at = 0; at < 3; at++)
    told.push(judge({ camera: "sends", light: 41 }));
  expect(told.at(-1)).toBe("fine");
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
  expect(cameraWarning("still", t)).toBe("Nenhuma imagem nova da câmera.");
});

test("the description is a WebVTT file with the same words, also with marks in a camera's name", () => {
  const file = decodeURIComponent(
    descriptionTrack("Câmera ligada: A <b> & C --> D.\n\nFim.").split(",")[1]!,
  );
  expect(file).toBe(
    "WEBVTT\n\n00:00.000 --> 99:59:59.000\nCâmera ligada: A &lt;b&gt; &amp; C --&gt; D. Fim.\n",
  );
});

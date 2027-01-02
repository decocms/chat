// Voice messages, in real Chromium against a real loopback Worker (DEV_EMAIL). CI runs it with the design-system suite
// (`bun scripts/application-ci.ts --suite design-system`, job browser-ui). The microphone is a generated
// sound file that Chromium plays as a fake device. The Worker of the test has no AI binding, so only the transcription's
// answer (`/stt`) comes from the test; the recording, the upload, the message and read_room are the real ones.
//
// Cases:
//  a  a computer: record, Escape pauses, listen, keep recording, send; the draft in the box stays; the other person has
//     the player with its dot and its transcript, plays it and the dot goes; one sound at a time
//  b  an agent's read_room has the transcript as the message's text, and says that it was a voice message
//  c  discard, and a recording that is too short, send nothing and turn the microphone off
//  d  a phone: hold and let go sends, drag left cancels, drag up locks
//  e  no permission and no microphone say so; nothing opens
//  f  the upload fails: "Not sent", and "Try again" sends the same recording; the transcription fails: the sound goes
//  g  you leave the thread, or hide the app, while you record: the recording is there, paused
//  h  an audio file that someone attaches is still a normal file
//  i  "Dictate text" in the + menu writes in the box and sends nothing
//  j  a new thread that starts with a voice message
//  l  the words: the one of the moment is marked, a click on a word plays from there, at another speed, paused, after an
//     edit, with two players, and in a message that has no times
//  m  opened as a file: a voice message has its words as captions, an attached sound has no track
//  k  the bar and the message have no accessibility violations
// Each look (phone and computer, light and dark) has its screenshots.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import {
  chromium,
  expect as baseExpect,
  type BrowserContextOptions,
  type Page,
} from "@playwright/test";
import { testAgent } from "./test-mcp";

const expect = baseExpect.configure({ timeout: 20_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Use a loopback test Worker with DEV_EMAIL enabled",
);
const output = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-voice-message";
await mkdir(output, { recursive: true });

/** Ten seconds that rise and fall as words do: a tone in syllables, with pauses. */
async function voiceFile() {
  const rate = 48_000,
    frames = rate * 10,
    data = Buffer.alloc(44 + frames * 2);
  data.write("RIFF");
  data.writeUInt32LE(data.length - 8, 4);
  data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write("data", 36);
  data.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) {
    const t = i / rate,
      syllable = Math.abs(Math.sin(t * 9)) ** 1.5,
      phrase = 0.25 + 0.75 * Math.abs(Math.sin(t * 1.3)),
      quiet = t % 3.1 > 2.7 ? 0.02 : 1;
    data.writeInt16LE(
      Math.round(
        Math.sin(t * 2 * Math.PI * (180 + 60 * Math.sin(t * 3))) *
          16_000 *
          syllable *
          phrase *
          quiet,
      ),
      44 + i * 2,
    );
  }
  const file = join(output, "voice.wav");
  await writeFile(file, data);
  return file;
}
const sound = await voiceFile();
const browser = await chromium.launch({
  headless: true,
  args: [
    "--no-sandbox",
    "--disable-gpu",
    "--disable-speech-api",
    "--autoplay-policy=no-user-gesture-required",
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    `--use-file-for-fake-audio-capture=${sound}`,
  ],
});
const pageErrors: string[] = [];
const results: Record<
  string,
  { ok: boolean; error?: string; detail?: unknown }
> = {};
const SAID =
  "I looked at the numbers this morning, and the second plan is better for us. Can you check the costs of the first month, and tell me before lunch if we can start on Monday? If not, we move the meeting to Wednesday and I tell the others.";
/** Ten words in each second. */
const TIMES = SAID.split(" ").map((_, index) => (index ? 10 : 0));
/** The same with a time for each phrase only: its words have one time. */
const PHRASE_TIMES = SAID.split(" ").map((_, index, all) =>
  index && /[.?]$/.test(all[index - 1]!) ? 150 : 0,
);
/** What the transcription answers: a text and when each word starts, or a refusal. */
let stt: { text?: string; words?: number[]; wait?: number } = {
  text: SAID,
  words: TIMES,
  wait: 0,
};

const DESKTOP: BrowserContextOptions = {
    viewport: { width: 1440, height: 900 },
  },
  PHONE: BrowserContextOptions = {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  };
async function person(
  email: string,
  look: BrowserContextOptions = DESKTOP,
  init?: () => void,
) {
  const context = await browser.newContext({ locale: "en-US", ...look });
  context.setDefaultTimeout(20_000);
  await context.addCookies([{ name: "vb_lang", value: "en", url: base }]);
  // The tracks that are open, so a test can see the microphone go off.
  await context.addInitScript(() => {
    const tracks: MediaStreamTrack[] = [];
    Object.defineProperty(window, "__openTracks", {
      get: () => tracks.filter((track) => track.readyState === "live").length,
    });
    const devices = navigator.mediaDevices;
    if (!devices) return;
    const open = devices.getUserMedia.bind(devices);
    devices.getUserMedia = async (constraints) => {
      const stream = await open(constraints);
      tracks.push(...stream.getTracks());
      return stream;
    };
  });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  page.on("dialog", (dialog) => void dialog.accept());
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
    console.log(`page error (${email}): ${error.stack ?? error.message}`);
  });
  await page.route("**/api/books/*/stt*", async (route) => {
    const answer = stt;
    if (answer.wait) await new Promise((done) => setTimeout(done, answer.wait));
    await route
      .fulfill(
        answer.text === undefined
          ? { status: 503, json: { error: "unavailable" } }
          : { json: { ok: true, text: answer.text, words: answer.words } },
      )
      .catch(() => {});
  });
  await page.goto(`${base}/api/dev/as?email=${encodeURIComponent(email)}`);
  return page;
}
const post = (page: Page, path: string, body: unknown) =>
  page.evaluate(
    async ([to, json]) =>
      (
        await fetch(to as string, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(json),
        })
      ).text(),
    [path, body] as const,
  );
const textarea = (page: Page) =>
    page.locator("[data-composer] textarea").first(),
  bar = (page: Page) => page.locator("[data-voice-bar]"),
  mic = (page: Page) => page.locator("[data-voice-record]").first(),
  messages = (page: Page) =>
    page.locator("[data-chat-message]:has([data-voice-message])"),
  openTracks = (page: Page) =>
    page.evaluate(
      () => (window as unknown as { __openTracks: number }).__openTracks,
    );
async function open(page: Page, id: string) {
  await page.goto(`${base}/b/${id}`);
  // A phone opens a room on its list of threads.
  if (
    !(await textarea(page)
      .isVisible()
      .catch(() => false))
  )
    await page.waitForTimeout(1000);
  if (!(await textarea(page).isVisible())) {
    const chat = page.getByRole("button", { name: "Chat", exact: true });
    if (await chat.count()) await chat.first().click();
  }
  await expect(textarea(page)).toBeVisible();
  await page.waitForTimeout(500);
  if (await page.getByRole("dialog").count()) {
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
}
/** To another room inside the app, as a press on a link to it: the page does not load again. */
const go = (page: Page, id: string) =>
  page.evaluate((id) => {
    const link = document.createElement("a");
    link.href = `/b/${id}`;
    link.setAttribute("data-nav", "");
    document.querySelector("main, [data-app-shell]")!.append(link);
    link.click();
    link.remove();
  }, id);
const phase = (page: Page, value: string) =>
  expect(bar(page)).toHaveAttribute("data-voice-bar", value);
const idle = (page: Page) => expect(bar(page)).toHaveCount(0);
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `${output}/${name}.png` });
/** A finger on the microphone, through the browser's own touch input. */
async function finger(page: Page) {
  // The checks that a tap does: in its place, enabled, and nothing over it.
  await mic(page).tap({ trial: true });
  const cdp = await page.context().newCDPSession(page),
    box = await mic(page).boundingBox();
  assert(box, "no microphone");
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  const touch = (type: string, dx = 0, dy = 0) =>
    cdp.send("Input.dispatchTouchEvent", {
      type: type as "touchStart",
      touchPoints: type === "touchEnd" ? [] : [{ x: x + dx, y: y + dy }],
    });
  return {
    down: () => touch("touchStart"),
    up: () => touch("touchEnd"),
    async move(dx: number, dy: number) {
      for (let i = 1; i <= 8; i++)
        await touch("touchMove", (dx * i) / 8, (dy * i) / 8);
    },
  };
}
async function run(
  name: string,
  page: Page | null,
  fn: () => Promise<unknown>,
) {
  try {
    const detail = await fn();
    results[name] = { ok: true, ...(detail ? { detail } : {}) };
    console.log(`PASS ${name}`);
  } catch (error) {
    results[name] = {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
    console.log(`FAIL ${name}: ${results[name].error}`);
    if (page) await shot(page, `failed-${name}`).catch(() => {});
  }
}

try {
  const ana = await person("ana@example.com"),
    bia = await person("bia@example.com");
  const newRoom = async (title: string) => {
    const id = JSON.parse(await post(ana, "/api/books", { title }))
      .id as string;
    assert(id, "no room");
    await post(ana, `/api/books/${id}/members`, { email: "bia@example.com" });
    await post(bia, `/api/books/${id}/invite`, { yes: true });
    return id;
  };
  const room = await newRoom("Voice"),
    other = await newRoom("Other room");

  await run("a-record-pause-listen-send", ana, async () => {
    await open(ana, room);
    await open(bia, room);
    await textarea(ana).fill("a draft that stays");
    await mic(ana).click();
    await phase(ana, "recording");
    await expect(ana.locator("[data-voice-send]")).toBeFocused();
    await expect(ana.locator("[data-voice-clock]")).toHaveText("0:03");
    // The bars come from the sound: they are not all as low as silence.
    const tall = await ana
      .locator("[data-voice-live] canvas")
      .evaluate((node) => {
        const canvas = node as HTMLCanvasElement,
          { width, height } = canvas,
          { data } = canvas.getContext("2d")!.getImageData(0, 0, width, height),
          // A bar taller than 6 px paints 4 px above the middle, on one column or more.
          row = Math.round(height / 2 - 4 * (height / canvas.clientHeight));
        let bars = 0,
          on = false;
        for (let x = 0; x < width; x++) {
          const paint = data[(row * width + x) * 4 + 3]! > 100;
          if (paint && !on) bars++;
          on = paint;
        }
        return bars;
      });
    assert(tall > 5, `a flat live waveform (${tall})`);
    await ana.keyboard.press("Escape");
    await phase(ana, "paused");
    await expect(ana.locator("[data-voice-play]").first()).toBeFocused();
    await ana.waitForTimeout(300);
    await ana.keyboard.press("Enter");
    await expect(bar(ana).locator("[data-voice-time]")).toHaveText("0:01");
    await ana.locator("[data-voice-resume]").click();
    await phase(ana, "recording");
    await expect(ana.locator("[data-voice-clock]")).toHaveText(/0:0[5-7]/);
    stt = { text: SAID, words: TIMES, wait: 2000 };
    await ana.locator("[data-voice-send]").click();
    await idle(ana);
    await expect(
      ana.locator("[data-outgoing='sending'] [data-voice-message]"),
    ).toBeVisible();
    await expect(ana.getByText("Transcribing…")).toBeVisible();
    await expect(messages(ana)).toHaveCount(1);
    await expect(messages(ana)).toContainText("second plan is better");
    await expect(textarea(ana)).toHaveValue("a draft that stays");
    assert.equal(await openTracks(ana), 0, "the microphone is still on");
    stt = { text: SAID, words: TIMES };
    // The other person.
    const got = messages(bia);
    await expect(got).toContainText("second plan is better");
    await expect(got.locator("[data-voice-unheard]")).toBeVisible();
    // The transcript is in the card, and the dot on the wave waits for the first play.
    await expect(
      got.locator("[data-voice-message] [data-voice-transcript]"),
    ).toBeVisible();
    await expect(got.locator("[data-voice-head]")).toHaveCount(0);
    await got.locator("[data-voice-more]").click();
    await expect(got.locator("[data-voice-more]")).toHaveText("Show less");
    await got.locator("[data-voice-more]").click();
    await got.locator("[data-voice-play]").click();
    await expect(got.locator("[data-voice-unheard]")).toHaveCount(0);
    await expect(got.locator("[data-voice-time]")).toHaveText("0:02");
    await expect(got.locator("[data-voice-total]")).toHaveText(/\/ 0:0[5-9]/);
    await expect(got.locator("[data-voice-head]")).toBeVisible();
    const player = got.locator("audio");
    const length = await player.evaluate(
      (audio) => (audio as HTMLAudioElement).duration,
    );
    assert(length > 4 && length < 10, `the file's length is ${length}`);
    const scrub = got.locator("[data-voice-scrub]");
    await scrub.focus();
    await bia.keyboard.press("Home");
    await expect(got.locator("[data-voice-time]")).toHaveText("0:00");
    await got.locator("[data-voice-speed]").click();
    assert.equal(
      await player.evaluate(
        (audio) => (audio as HTMLAudioElement).playbackRate,
      ),
      1.5,
    );
    await scrub.focus();
    await bia.keyboard.press("End");
    await expect(got.locator("[data-voice-play]")).toHaveAttribute(
      "aria-label",
      "Play",
    );
    return { length };
  });

  await run("b-read-room", ana, async () => {
    const agent = await testAgent(ana, base);
    await agent.switchOn(room);
    const read = JSON.stringify(await agent("read_room", { room_id: room }));
    assert(read.includes("second plan is better"), "no transcript");
    assert(read.includes("automatic transcript"), "no voice note");
    assert(/voice-[\d-]+\.(webm|m4a|ogg)/.test(read), "no audio file");
    // The words' times are for the app: an agent does not pay for them.
    assert(!/"(words|wave)"/.test(read.replaceAll("\\", "")), "the times");
  });

  await run("c-discard-and-short", ana, async () => {
    await open(ana, room);
    await mic(ana).click();
    await phase(ana, "recording");
    await ana.waitForTimeout(1200);
    await ana.locator("[data-voice-discard]").click();
    await idle(ana);
    await expect(ana.locator("[data-voice-status]").first()).toHaveText(
      "Recording discarded",
    );
    await expect(textarea(ana)).toBeFocused();
    await mic(ana).click();
    await phase(ana, "recording");
    await ana.locator("[data-voice-send]").click();
    await idle(ana);
    await expect(ana.getByText("The recording is too short.")).toBeVisible();
    await expect(messages(ana)).toHaveCount(1);
    assert.equal(await openTracks(ana), 0);
  });

  const phone = await person("ana@example.com", PHONE);
  await run("d-phone-hold", phone, async () => {
    await open(phone, room);
    const before = await messages(phone).count();
    const holds = (step: string) =>
      expect(bar(phone), `the finger that will ${step}`).toHaveAttribute(
        "data-voice-bar",
        "hold",
      );
    // Drag left: canceled.
    let touch = await finger(phone);
    await touch.down();
    await holds("cancel");
    await expect(phone.locator("[data-voice-clock]")).toHaveText("0:01");
    await touch.move(-140, 0);
    await idle(phone);
    await touch.up();
    await phone.waitForTimeout(500);
    await idle(phone);
    // Drag up: locked, and the finger can go.
    touch = await finger(phone);
    await touch.down();
    await holds("lock");
    await touch.move(0, -90);
    await phase(phone, "recording");
    await touch.up();
    await phone.waitForTimeout(500);
    await phase(phone, "recording");
    await phone.locator("[data-voice-discard]").tap();
    await idle(phone);
    await expect(messages(phone)).toHaveCount(before);
    // Let go: sent.
    touch = await finger(phone);
    await touch.down();
    await holds("send");
    await expect(phone.locator("[data-voice-clock]")).toHaveText("0:02");
    await touch.up();
    await idle(phone);
    await expect(messages(phone)).toHaveCount(before + 1);
    // Past the time in which the click of the finger that let go is not a press.
    await phone.waitForTimeout(500);
    // A tap starts one that goes on by itself.
    await mic(phone).tap();
    await phase(phone, "recording");
    await phone.waitForTimeout(600);
    await phase(phone, "recording");
    await phone.locator("[data-voice-discard]").tap();
    await idle(phone);
    assert.equal(await openTracks(phone), 0);
  });

  for (const [name, words] of [
    ["NotAllowedError", "No microphone access."],
    ["NotFoundError", "No microphone found."],
  ] as const)
    await run(`e-${name}`, null, async () => {
      const page = await person(
        "ana@example.com",
        DESKTOP,
        name === "NotAllowedError"
          ? () => {
              navigator.mediaDevices.getUserMedia = () =>
                Promise.reject(new DOMException("no", "NotAllowedError"));
            }
          : () => {
              navigator.mediaDevices.getUserMedia = () =>
                Promise.reject(new DOMException("no", "NotFoundError"));
            },
      );
      await open(page, room);
      await mic(page).click();
      await expect(page.getByText(words)).toBeVisible();
      await idle(page);
      await shot(page, `e-${name}`);
      await page.context().close();
    });

  await run("f-failures", ana, async () => {
    await open(ana, room);
    const before = await messages(ana).count();
    await ana.route("**/api/books/*/files*", (route) =>
      route.request().method() === "POST" ? route.abort() : route.continue(),
    );
    await mic(ana).click();
    await expect(ana.locator("[data-voice-clock]")).toHaveText("0:02");
    await ana.locator("[data-voice-send]").click();
    const failed = ana.locator("[data-outgoing='failed']");
    await expect(failed).toContainText("Not sent");
    // Its sound is still here.
    await failed.locator("[data-voice-play]").click();
    await expect(failed.locator("[data-voice-time]")).toHaveText("0:01");
    await shot(ana, "f-not-sent");
    await ana.unroute("**/api/books/*/files*");
    await failed.locator("[data-outgoing-retry]").click();
    await expect(messages(ana)).toHaveCount(before + 1);
    await expect(ana.locator("[data-outgoing]")).toHaveCount(0);
    stt = {};
    await mic(ana).click();
    await expect(ana.locator("[data-voice-clock]")).toHaveText("0:02");
    await ana.locator("[data-voice-send]").click();
    await expect(messages(ana)).toHaveCount(before + 2);
    await expect(messages(ana).last()).toContainText("No transcript.");
    await shot(ana, "f-no-transcript");
    stt = { text: SAID, words: TIMES };
  });

  await run("g-leave-and-hide", ana, async () => {
    await open(ana, room);
    await mic(ana).click();
    await expect(ana.locator("[data-voice-clock]")).toHaveText("0:02");
    // Another app on top.
    await ana.evaluate(() => {
      Object.defineProperty(document, "visibilityState", {
        value: "hidden",
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
      Reflect.deleteProperty(document, "visibilityState");
    });
    await phase(ana, "paused");
    await ana.locator("[data-voice-resume]").click();
    await phase(ana, "recording");
    await go(ana, other);
    await ana.waitForURL(`**/b/${other}**`);
    await idle(ana);
    await expect.poll(() => openTracks(ana)).toBe(0);
    await ana.goBack();
    await phase(ana, "paused");
    await expect(ana.locator("[data-voice-resume]")).toBeDisabled();
    const before = await messages(ana).count();
    await ana.locator("[data-voice-send]").click();
    await expect(messages(ana)).toHaveCount(before + 1);
    // Sent, and you leave at once: it still goes.
    stt = { text: "sent as I left", wait: 1500 };
    await mic(ana).click();
    await expect(ana.locator("[data-voice-clock]")).toHaveText("0:02");
    await ana.locator("[data-voice-send]").click();
    await go(ana, other);
    await ana.waitForURL(`**/b/${other}**`);
    await expect(bia.getByText("sent as I left")).toBeVisible();
    // You are back: it is one message, and nothing waits.
    await ana.goBack();
    await expect(ana.getByText("sent as I left")).toHaveCount(1);
    await expect(ana.locator("[data-outgoing]")).toHaveCount(0);
    await idle(ana);
    stt = { text: SAID, words: TIMES };
  });

  await run("h-attached-audio", bia, async () => {
    await open(bia, room);
    const voices = await messages(bia).count();
    await bia
      .locator('[data-composer] input[type="file"]')
      .setInputFiles(sound);
    await expect(
      bia.locator("[data-composer] [data-composer-attachment]"),
    ).not.toContainText(/Uploading/);
    await bia.locator("[data-composer-send]").click();
    const file = bia.locator(
      "[data-chat-message] [data-message-attachments] audio[controls]",
    );
    await expect(file).toHaveCount(1);
    await expect(messages(bia)).toHaveCount(voices);
    // One sound at a time, whatever the player.
    await messages(bia).first().locator("[data-voice-play]").click();
    const voice = messages(bia).first().locator("audio");
    const paused = (one: typeof voice) =>
      one.evaluate((audio) => (audio as HTMLAudioElement).paused);
    await expect.poll(() => paused(voice)).toBe(false);
    await file.evaluate((audio) => (audio as HTMLAudioElement).play());
    await expect.poll(() => paused(voice)).toBe(true);
    assert.equal(await paused(file), false);
  });

  await run("i-dictate-text", ana, async () => {
    await open(ana, room);
    const before = await ana.locator("[data-chat-message]").count();
    stt = { text: "words in the box" };
    await textarea(ana).fill("");
    await ana.locator("[data-composer-more]").click();
    await ana.getByRole("menuitem", { name: "Dictate text" }).click();
    await expect(ana.locator("[data-composer-recording]")).toBeVisible();
    await ana.waitForTimeout(1500);
    await ana
      .getByRole("button", { name: "Stop dictating", exact: true })
      .click();
    await expect(textarea(ana)).toHaveValue("words in the box");
    await expect(ana.locator("[data-chat-message]")).toHaveCount(before);
    await textarea(ana).fill("");
    stt = { text: SAID, words: TIMES };
  });

  await run("j-new-thread", ana, async () => {
    await open(ana, room);
    await ana.locator("body").click({ position: { x: 700, y: 300 } });
    await ana.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await ana.keyboard.press("Control+Alt+KeyN");
    const box = ana.locator("[data-new-thread-composer]");
    await expect(box.locator("textarea")).toBeVisible();
    await box.locator("[data-voice-record]").click();
    await expect(box.locator("[data-voice-clock]")).toHaveText("0:02");
    // Escape pauses, and the dialog stays.
    await ana.keyboard.press("Escape");
    await expect(box.locator("[data-voice-bar='paused']")).toBeVisible();
    await shot(ana, "j-new-thread");
    await box.locator("[data-voice-send]").click();
    await expect(box).toHaveCount(0);
    await expect(messages(ana)).toHaveCount(1);
    await expect(messages(ana)).toContainText("second plan is better");
  });

  await run("l-words", bia, async () => {
    const words = await newRoom("Words");
    await open(ana, words);
    const say = async (answer: typeof stt) => {
      stt = answer;
      const before = await messages(ana).count();
      await mic(ana).click();
      await expect(ana.locator("[data-voice-clock]")).toHaveText("0:06");
      await ana.locator("[data-voice-send]").click();
      await expect(messages(ana)).toHaveCount(before + 1);
      await expect(ana.locator("[data-outgoing]")).toHaveCount(0);
    };
    await say({ text: SAID, words: TIMES });
    await say({ text: SAID, words: TIMES });
    await say({ text: SAID });
    stt = { text: SAID, words: TIMES };
    // The live ranges in the texts: the browser moves each one at each change of the page.
    await bia.addInitScript(() => {
      const start = Range.prototype.setStart;
      Range.prototype.setStart = function (node, offset) {
        if (node.parentElement?.closest("[data-voice-transcript]"))
          document.documentElement.dataset.voiceRanges = "yes";
        start.call(this, node, offset);
      };
    });
    await open(bia, words);
    await expect(messages(bia)).toHaveCount(3);
    const [one, two, old] = [0, 1, 2].map((at) => messages(bia).nth(at)) as [
      ReturnType<typeof messages>,
      ReturnType<typeof messages>,
      ReturnType<typeof messages>,
    ];
    /** The marked word, its place in the text, and the sound's time, all at the same moment. */
    const now = (message: typeof one) =>
      message.evaluate((node) => {
        const audio = node.querySelector("audio")!,
          box = node.querySelector("[data-rich-content]")!,
          mark = node
            .querySelector("[data-voice-word]")
            ?.getBoundingClientRect(),
          walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT),
          range = document.createRange();
        const state = {
          at: audio.currentTime,
          paused: audio.paused,
          scroll: box.scrollTop,
          cues: audio.textTracks[0]?.cues?.length,
        };
        let index = 0;
        while (mark && walk.nextNode()) {
          const text = walk.currentNode as Text;
          for (const word of text.data.matchAll(/\S+/g)) {
            range.setStart(text, word.index);
            range.setEnd(text, word.index + word[0].length);
            const rect = range.getBoundingClientRect();
            if (
              Math.abs(rect.x - 2 - mark.x) < 1 &&
              Math.abs(rect.y - 1 - mark.y) < 1
            )
              return { ...state, index, word: word[0] };
            index++;
          }
        }
        return { ...state, index: undefined, word: undefined };
      });
    const follows = async (message: typeof one) => {
      const seen = await now(message);
      assert(seen.index !== undefined, "no word is marked");
      assert(
        Math.abs(seen.index - Math.floor(seen.at * 10)) <= 1,
        `at ${seen.at} s the word is ${seen.index} (${seen.word})`,
      );
      return seen;
    };
    const pointOf = async (message: typeof one, word: string) => {
      const point = await message.evaluate((node, word) => {
        const box = node.querySelector("[data-rich-content]")!,
          walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT),
          range = document.createRange();
        while (walk.nextNode()) {
          const text = walk.currentNode as Text,
            at = text.data.indexOf(word);
          if (at < 0) continue;
          range.setStart(text, at);
          range.setEnd(text, at + word.length);
          const rect = range.getBoundingClientRect();
          return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
        }
      }, word);
      assert(point, `no ${word}`);
      return point;
    };
    const click = async (message: typeof one, word: string) => {
      const { x, y } = await pointOf(message, word);
      await bia.mouse.click(x, y);
    };
    const play = (message: typeof one) =>
      message.locator("[data-voice-play]").click();
    const firstSeekOf = async (message: typeof one) => {
      const audio = message.locator("audio");
      await audio.evaluate((node: HTMLAudioElement) => {
        node.addEventListener(
          "seeked",
          () => {
            node.dataset.testFirstWordSeek = String(node.currentTime);
          },
          { once: true },
        );
      });
      return async () =>
        Number(await audio.getAttribute("data-test-first-word-seek"));
    };

    // No mark before the first play, and no Tab stop for a word: "Show all" is the only one.
    await expect(one.locator("[data-voice-word]")).toHaveCount(0);
    await expect(
      one
        .locator("[data-voice-transcript]")
        .locator("a, button, [tabindex], [role]"),
    ).toHaveCount(1);
    // A text that never played costs nothing: its words have no places yet.
    await expect(bia.locator("html")).not.toHaveAttribute("data-voice-ranges");
    // The first tap has no move before it, and it still finds its word.
    const first = await pointOf(two, "looked");
    const firstSeek = await firstSeekOf(two);
    await two.locator("[data-rich-content]").evaluate(
      (node, { x, y }) =>
        void node.dispatchEvent(
          new MouseEvent("click", {
            bubbles: true,
            clientX: x,
            clientY: y,
          }),
        ),
      first,
    );
    // The play request can resolve before the first seek finishes loading.
    await expect.poll(firstSeek).toBeGreaterThanOrEqual(0.09);
    await expect.poll(async () => (await now(two)).paused).toBe(false);
    await expect(two.locator("[data-voice-word]")).toHaveCount(1);
    await follows(two);
    await play(two);

    await play(one);
    await expect(one.locator("[data-voice-word]")).toHaveCount(1);
    for (let i = 0; i < 5; i++) {
      await follows(one);
      await bia.waitForTimeout(230);
    }
    assert.equal((await now(one)).cues, 4, "a caption for each phrase");
    await play(one);
    const paused = await follows(one);
    assert(paused.paused);
    await bia.waitForTimeout(300);
    assert.equal((await now(one)).index, paused.index, "it moves paused");

    // A click on a word plays from it, and a faster sound takes its words with it.
    await one.locator("[data-voice-more]").click();
    await one.locator("[data-voice-speed]").click();
    await one.locator("[data-voice-speed]").click();
    await click(one, "costs");
    const from = SAID.split(" ").indexOf("costs");
    const clicked = await follows(one);
    assert(!clicked.paused && clicked.at >= from / 10 - 0.01);
    await bia.waitForTimeout(400);
    const fast = await follows(one);
    assert(fast.at > clicked.at + 0.5, "not at 2x");

    // Closed, the two lines go with the voice.
    await one.locator("[data-voice-more]").click();
    await expect.poll(async () => (await now(one)).scroll).toBeGreaterThan(0);
    // At the end it is a message as before.
    await expect(one.locator("[data-voice-word]")).toHaveCount(0);
    assert.equal((await now(one)).scroll, 0);

    // The keyboard: the waveform moves the word, and says what is there.
    const scrub = one.locator("[data-voice-scrub]");
    await scrub.focus();
    await bia.keyboard.press("ArrowRight");
    await bia.keyboard.press("ArrowRight");
    await expect(one.locator("[data-voice-word]")).toHaveCount(1);
    await expect(scrub).toHaveAttribute(
      "aria-valuetext",
      /^0:02 of 0:0\d\. Can you check the costs/,
    );

    // Two players: one sound, and each keeps its own word.
    await play(one);
    await bia.waitForTimeout(300);
    await play(two);
    await bia.waitForTimeout(300);
    assert((await now(one)).paused);
    await follows(one);
    assert(!(await follows(two)).paused);
    await play(two);

    // To select the text with the mouse does not play it.
    const line = (await two.locator("[data-rich-content]").boundingBox())!;
    await bia.mouse.move(line.x + 4, line.y + 10);
    await bia.mouse.down();
    await bia.mouse.move(line.x + 120, line.y + 10, { steps: 6 });
    await bia.mouse.up();
    const selected = await bia.evaluate(() => getSelection()!.toString());
    assert(SAID.includes(selected) && selected.length > 5, selected);
    assert((await now(two)).paused, "a selection plays");
    // A selection in another message does not stop a click here.
    await one.locator("[data-rich-content]").selectText();
    await click(two, "numbers");
    await expect.poll(async () => (await now(two)).paused).toBe(false);
    await play(two);

    // A message with no times: the sound, and the text as it was.
    await click(old, "numbers");
    await bia.waitForTimeout(200);
    assert((await now(old)).paused, "a text with no times plays");
    await play(old);
    await expect(old.locator("[data-voice-time]")).toHaveText("0:01");
    await expect(old.locator("[data-voice-word]")).toHaveCount(0);

    // Times for the phrases only: all the phrase is marked, one mark on each line, and a click plays from its start.
    await say({ text: SAID, words: PHRASE_TIMES });
    await expect(messages(bia)).toHaveCount(4);
    const phrased = messages(bia).nth(3);
    await phrased.locator("[data-voice-more]").click();
    await phrased.scrollIntoViewIfNeeded();
    await click(phrased, "costs");
    const marked = () =>
      phrased.evaluate((node) => {
        const box = node.querySelector("[data-rich-content]")!,
          marks = [...node.querySelectorAll("[data-voice-word]")].map((mark) =>
            mark.getBoundingClientRect(),
          ),
          walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT),
          range = document.createRange(),
          words: string[] = [];
        while (walk.nextNode()) {
          const text = walk.currentNode as Text;
          for (const word of text.data.matchAll(/\S+/g)) {
            range.setStart(text, word.index);
            range.setEnd(text, word.index + word[0].length);
            const { x, y, width, height } = range.getBoundingClientRect();
            if (
              marks.some(
                (mark) =>
                  x + width / 2 > mark.left &&
                  x + width / 2 < mark.right &&
                  y + height / 2 > mark.top &&
                  y + height / 2 < mark.bottom,
              )
            )
              words.push(word[0]);
          }
        }
        return {
          said: words.join(" "),
          marks: marks.length,
          lines: new Set(marks.map((mark) => Math.round(mark.top))).size,
          at: node.querySelector("audio")!.currentTime,
        };
      });
    await expect
      .poll(async () => (await marked()).said)
      .toBe(
        "Can you check the costs of the first month, and tell me before lunch if we can start on Monday?",
      );
    // The mark is there at once, and the sound when its file came.
    await expect.poll(async () => (await marked()).at).toBeGreaterThan(0);
    const phrase = await marked();
    assert(phrase.at >= 1.49 && phrase.at < 3, `it plays at ${phrase.at}`);
    assert(phrase.marks > 1);
    assert.equal(phrase.marks, phrase.lines, "one mark on each line");
    await bia.screenshot({ path: join(output, "l-phrases.png") });
    await play(phrased);
    stt = { text: SAID, words: TIMES };

    // An edit that keeps the words keeps their times; another text has none.
    const edit = async (message: typeof one, from: string, to: string) => {
      await message.hover();
      await message
        .locator("[data-message-toolbar] [data-edit-message]")
        .click();
      const box = message.locator("[data-message-editor] textarea");
      await box.fill((await box.inputValue()).replace(from, to));
      await box.press("Enter");
      await expect(box).toHaveCount(0);
    };
    await edit(messages(ana).nth(1), "this morning", "this afternoon");
    await expect(two).toContainText("this afternoon");
    await play(two);
    await bia.waitForTimeout(400);
    await follows(two);
    await play(two);
    await edit(
      messages(ana).nth(1),
      (await two.locator("[data-rich-content]").innerText()).trim(),
      "Never mind, I was wrong about all of it.",
    );
    await expect(two).toContainText("Never mind");
    await expect(two.locator("[data-voice-word]")).toHaveCount(0);

    // Rich text consumes the newlines around a quote, but its words keep their own times.
    await say({ text: "Alpha Beta Gamma", words: [0, 100, 100] });
    await expect(messages(bia)).toHaveCount(5);
    await edit(
      messages(ana).last(),
      "Alpha Beta Gamma",
      "Alpha\n> Beta\nGamma",
    );
    const quoted = messages(bia).last();
    await expect(quoted.locator("blockquote")).toHaveText("Beta");
    await quoted.locator("[data-voice-more]").click();
    await quoted.scrollIntoViewIfNeeded();
    const quoteSeek = await firstSeekOf(quoted);
    await click(quoted, "Beta");
    await expect.poll(quoteSeek).toBeGreaterThanOrEqual(0.99);
    await play(quoted);
  });

  await run("m-file", ana, async () => {
    const files = await newRoom("Files");
    await open(ana, files);
    stt = { text: SAID, words: TIMES };
    await mic(ana).click();
    await expect(ana.locator("[data-voice-clock]")).toHaveText("0:06");
    await ana.locator("[data-voice-send]").click();
    await expect(messages(ana)).toHaveCount(1);
    await expect(ana.locator("[data-outgoing]")).toHaveCount(0);
    await ana
      .locator('[data-composer] input[type="file"]')
      .setInputFiles(sound);
    await expect(
      ana.locator("[data-composer] [data-composer-attachment]"),
    ).not.toContainText(/Uploading/);
    await ana.locator("[data-composer-send]").click();
    const attached = ana.locator("audio[data-message-audio][controls]");
    await expect(attached).toHaveCount(1);
    await expect(ana.locator("[data-outgoing]")).toHaveCount(0);
    await messages(ana).locator("[data-voice-play]").click();
    const idOf = async (audio: typeof attached) => {
      await expect(audio).toHaveAttribute("src", /\/files\/[0-9a-f]+$/);
      return (await audio.getAttribute("src"))!.split("/").at(-1)!;
    };
    const voice = await idOf(messages(ana).locator("audio")),
      other = await idOf(attached);
    /** The captions of the file's player in the viewer. */
    const captions = async (id: string, page = ana) => {
      // A new load, as in a new tab. A reload just after only the hash changed can come while the viewer writes its
      // history entry, and then the address has no file.
      await page.goto("about:blank");
      await page.goto(`${base}/b/${files}#f${id}`);
      const player = page.locator(
        `[data-file-viewer][data-file-id="${id}"] audio`,
      );
      await expect
        .poll(() => player.evaluate((node: HTMLAudioElement) => node.duration))
        .toBeGreaterThan(0);
      return () =>
        player.evaluate((node: HTMLAudioElement) =>
          [...node.textTracks].map(({ kind, label, cues }) => ({
            kind,
            label,
            said: [...(cues ?? [])].map((cue) =>
              (cue as VTTCue).text.replace(/<[^>]*>/g, ""),
            ),
          })),
        );
    };
    /** The rows of the player's own "more" menu, opened with the keyboard. */
    const cdp = await ana.context().newCDPSession(ana);
    const tree = async () =>
      (await cdp.send("Accessibility.getFullAXTree")).nodes
        .filter((node) => !node.ignored)
        .map(({ role, name, properties }) => ({
          role: String(role?.value),
          name: String(name?.value),
          focused: !!properties?.find(({ name }) => name === "focused")?.value
            .value,
        }));
    const menu = async (picture: string) => {
      await ana.locator("[data-file-viewer] audio").focus();
      const onMore = async () =>
        (await tree()).some(
          ({ focused, name }) => focused && /more media controls/i.test(name),
        );
      for (let i = 0; i < 10 && !(await onMore()); i++)
        await ana.keyboard.press("Tab");
      assert(await onMore(), "no keyboard way to the menu");
      await ana.keyboard.press("Enter");
      const rows = async () =>
        (await tree())
          .filter(({ role }) => role === "menuitem")
          .map(({ name }) => name);
      await expect.poll(async () => (await rows()).length).toBeGreaterThan(0);
      await shot(ana, picture);
      return rows();
    };

    // The words of its message, a caption for each phrase.
    const spoken = await captions(voice);
    await expect.poll(async () => (await spoken())[0]?.said.length).toBe(4);
    const [track, ...rest] = await spoken();
    assert.deepEqual(rest, []);
    assert.equal(track?.kind, "captions");
    assert.equal(track.label, "Transcript");
    assert.equal(track.said.join(" "), SAID);
    const withWords = await menu("m-voice-menu");
    assert(
      withWords.some((row) => row.includes("Transcript")),
      `no captions in the menu: ${withWords.join(", ")}`,
    );
    // What the other file says is not known: no track, never an empty one.
    assert.deepEqual(await (await captions(other))(), []);
    const without = await menu("m-attached-menu");
    assert.equal(without.length, withWords.length - 1, without.join(", "));

    // The message of the file is not in what the room loaded: it plays, and has no track.
    const late = await person("bia@example.com");
    let cut = 0;
    await late.route(/\/api\/(rpc|books\/\w+\/messages)/, async (route) => {
      // The page can leave while it waits for an answer.
      const response = await route.fetch().catch(() => null);
      if (!response) return;
      const body = await response.text();
      if (!body.includes(SAID))
        return route.fulfill({ response }).catch(() => {});
      const json: unknown = JSON.parse(body, (_, value) => {
        if (!Array.isArray(value)) return value;
        const kept = value.filter((one) => one?.text !== SAID);
        cut += value.length - kept.length;
        return kept;
      });
      await route.fulfill({ response, json }).catch(() => {});
    });
    // Nor in a copy that the home kept on this device.
    await (
      await late.context().newCDPSession(late)
    ).send("Storage.clearDataForOrigin", {
      origin: base,
      storageTypes: "indexeddb,local_storage",
    });
    const unknown = await captions(voice, late);
    assert(cut > 0, "the room's answer had no voice message to take out");
    await expect(messages(late)).toHaveCount(0);
    assert.deepEqual(await unknown(), []);
    await shot(late, "m-not-loaded");
    await late.context().close();
    return { withWords, without };
  });

  // Every state of the approved mock, in each look.
  for (const [device, look] of [
    ["desktop", DESKTOP],
    ["phone", PHONE],
  ] as const)
    for (const colorScheme of ["light", "dark"] as const) {
      const at = `${device}-${colorScheme}`;
      const page = await person("ana@example.com", { ...look, colorScheme });
      await run(`k-${at}`, page, async () => {
        const press = (selector: string) =>
          device === "phone"
            ? page.locator(selector).tap()
            : page.locator(selector).click();
        const quiet = await newRoom(`Launch ${at}`);
        await open(page, quiet);
        await shot(page, `${at}-1-idle`);
        if (device === "phone") {
          const touch = await finger(page);
          await touch.down();
          await expect(page.locator("[data-voice-clock]")).toHaveText("0:02");
          await touch.move(-30, 0);
          await shot(page, `${at}-2-hold`);
          await touch.move(0, -90);
          await phase(page, "recording");
          await touch.up();
        } else await mic(page).click();
        await expect(page.locator("[data-voice-clock]")).toHaveText("0:05");
        await shot(page, `${at}-3-recording`);
        const violations: unknown[] = [];
        const check = async () => {
          const found = await new AxeBuilder({ page })
            .include("[data-composer]")
            .analyze();
          violations.push(
            ...found.violations.map((one) => [
              one.id,
              one.nodes.map((node) => node.html.slice(0, 200)),
            ]),
          );
        };
        await check();
        await press("[data-voice-pause]");
        await phase(page, "paused");
        await shot(page, `${at}-4-paused`);
        await check();
        stt = { text: SAID, words: TIMES, wait: 2500 };
        await press("[data-voice-send]");
        await expect(page.getByText("Transcribing…")).toBeVisible();
        await shot(page, `${at}-5-sending`);
        await expect(messages(page)).toHaveCount(1);
        await page.waitForTimeout(600);
        await shot(page, `${at}-6-sent`);
        stt = { text: SAID, words: TIMES };
        const message = await new AxeBuilder({ page })
          .include("[data-voice-message]")
          .include("[data-voice-transcript]")
          .analyze();
        violations.push(
          ...message.violations.map((one) => [
            one.id,
            one.nodes.map(
              (node) =>
                `${node.html.slice(0, 200)} ${node.any.map((check) => check.message).join()}`,
            ),
          ]),
        );
        await press("[data-voice-message] [data-voice-play]");
        await expect(messages(page).locator("[data-voice-time]")).toHaveText(
          "0:02",
        );
        await expect(page.locator("[data-voice-word]")).not.toHaveCount(0);
        await shot(page, `${at}-7-playing`);
        await press("[data-composer-more]");
        await expect(
          page.getByRole("menuitem", { name: "Dictate text" }),
        ).toBeVisible();
        await page.waitForTimeout(300);
        await shot(page, `${at}-8-menu`);
        await press("[data-composer-dictate]");
        await expect(page.locator("[data-composer-recording]")).toBeVisible();
        await page.waitForTimeout(1200);
        await shot(page, `${at}-9-dictating`);
        assert.deepEqual(violations, []);
      });
      await page.context().close();
    }
} finally {
  await writeFile(
    `${output}/results.json`,
    JSON.stringify(results, null, 2) + "\n",
  );
  await browser.close();
}
console.log(JSON.stringify(results, null, 2));
assert.deepEqual(pageErrors, []);
const failed = Object.entries(results).filter(([, r]) => !r.ok);
assert.equal(
  failed.length,
  0,
  `Failed: ${failed.map(([name]) => name).join(", ")}`,
);

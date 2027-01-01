/** My camera's preview in the built gallery, with a camera that the test paints: the warning over a picture that is
 *  black or has stopped, for everybody, and the same words for a screen reader. No backend and no real camera. */
import AxeBuilder from "@axe-core/playwright";
import { chromium, expect as baseExpect, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { galleryPath, serveBuiltGallery } from "./browser-static-gallery";

const expect = baseExpect.configure({ timeout: 15_000 });
const output = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-camera-warning";
await mkdir(output, { recursive: true });
const gallery = await serveBuiltGallery(
  process.env.TEST_GALLERY_ROOT ??
    resolve(import.meta.dirname, "../dist-gallery"),
);

/** A camera of the page: `camera.light` is its picture's light (0 to 255), `camera.face` the light of a face
 *  in it (0: nobody), `camera.frozen` gives no new frame
 *  while the track says that it is live, and `camera.stop()` unplugs it. */
function paintedCamera() {
  const camera = {
    light: 150,
    face: 0,
    frozen: false,
    live: () => false,
    stop: () => {},
  };
  Object.assign(window, { camera });
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ink = canvas.getContext("2d")!;
  setInterval(() => {
    if (camera.frozen) return;
    ink.fillStyle = `rgb(${camera.light} ${camera.light} ${camera.light})`;
    ink.fillRect(0, 0, 640, 360);
    if (camera.face) {
      ink.fillStyle = `rgb(${camera.face} ${camera.face} ${camera.face})`;
      ink.fillRect(260, 90, 120, 160);
    }
    // A frame goes out only when the picture changes.
    ink.fillStyle = `rgb(${camera.light} ${camera.light} ${Math.min(255, camera.light + (Date.now() % 9))})`;
    ink.fillRect(0, 0, 4, 4);
  }, 100);
  const devices = {
    getUserMedia: async () => {
      const stream = canvas.captureStream(10);
      camera.live = () =>
        stream.getVideoTracks().every((track) => {
          return track.readyState === "live" && !track.muted;
        });
      camera.stop = () =>
        stream.getTracks().forEach((track) => {
          track.stop();
          track.dispatchEvent(new Event("ended"));
        });
      return stream;
    },
    enumerateDevices: async () => [],
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: devices,
  });
}
const freeze = (page: Page, frozen: boolean) =>
  page.evaluate((to) => {
    (window as unknown as { camera: { frozen: boolean } }).camera.frozen = to;
  }, frozen);
const hide = (page: Page, hidden: boolean) =>
  page.evaluate((to) => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: to,
    });
  }, hidden);
const face = (page: Page, value: number) =>
  page.evaluate((to) => {
    (window as unknown as { camera: { face: number } }).camera.face = to;
  }, value);
const light = (page: Page, value: number) =>
  page.evaluate((to) => {
    (window as unknown as { camera: { light: number } }).camera.light = to;
  }, value);

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
try {
  for (const [name, width, height, theme] of [
    ["desktop-light", 1440, 900, "light"],
    ["desktop-dark", 1440, 900, "dark"],
    ["phone-light", 390, 844, "light"],
    ["phone-dark", 390, 844, "dark"],
    ["landscape-light", 844, 390, "light"],
  ] as const) {
    const context = await browser.newContext({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(
      `${gallery.base}${galleryPath}?probe=call&n=2&theme=${theme}${width < 768 ? "&phone=1" : ""}`,
    );
    await expect(page.locator("[data-call-camera]").first()).toBeVisible();
    // After the page: another fixture of the gallery puts its microphone there when it loads.
    await page.evaluate(paintedCamera);
    await page.locator("[data-call-camera]").first().click();
    const dialog = page.locator("[data-camera-dialog]"),
      warning = dialog.locator("[data-camera-warning]"),
      says = dialog.getByRole("status");
    await expect(says).toHaveText(/^Câmera ligada/);
    // A good picture has no warning, also after the looks that change the answer.
    await page.waitForTimeout(3500);
    await expect(warning).toHaveCount(0);

    // A face that you see well in a dark room is not a covered camera.
    await face(page, 120);
    await light(page, 3);
    await page.waitForTimeout(4500);
    await expect(warning).toHaveCount(0);
    await face(page, 0);

    await light(page, 2);
    await expect(warning).toBeVisible();
    await expect(warning).toHaveText(
      "Imagem quase toda preta. Veja se a câmera está tampada.",
    );
    await expect(says).toContainText("Imagem quase toda preta.");
    // In view with no scroll, also on a phone on its side.
    await expect(warning).toBeInViewport({ ratio: 1 });
    // Inside the picture, which keeps its size.
    const box = (await warning.boundingBox())!,
      picture = (await dialog.locator("video").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(picture.x);
    expect(box.x + box.width).toBeLessThanOrEqual(picture.x + picture.width);
    expect(box.y).toBeGreaterThanOrEqual(picture.y);
    expect(box.y + box.height).toBeLessThanOrEqual(picture.y + picture.height);
    await page.screenshot({ path: join(output, `${name}-dark-picture.png`) });
    const { violations } = await new AxeBuilder({ page })
      .include("[data-camera-dialog]")
      .analyze();
    const nodes = violations.flatMap((one) =>
        one.nodes.map((node) => `${one.id}: ${node.html.slice(0, 160)}`),
      ),
      mine = await new AxeBuilder({ page })
        .include("[data-camera-view]")
        .analyze();
    // The rest of the dialog is not this check's: it is only told.
    if (nodes.length) console.info(name, nodes);
    expect(mine.violations.map((one) => one.id)).toEqual([]);

    // Uncovered: it goes away by itself.
    await light(page, 150);
    await expect(warning).toHaveCount(0);
    await expect(says).not.toContainText("preta");

    // The description is a real track of the picture, with the words of now.
    const cue = () =>
      dialog.locator("video").evaluate((video: HTMLVideoElement) => {
        const track = video.textTracks[0];
        return [track?.kind, (track?.activeCues?.[0] as VTTCue)?.text];
      });
    await expect.poll(cue).toEqual(["descriptions", await says.textContent()]);

    // Frozen with a bright picture, and the track still says that it is live. Not while the tab is hidden.
    await hide(page, true);
    await freeze(page, true);
    await page.waitForTimeout(4500);
    await expect(warning).toHaveCount(0);
    await hide(page, false);
    await expect(warning).toHaveText("Nenhuma imagem nova da câmera.");
    await expect(says).toContainText("Nenhuma imagem nova da câmera.");
    expect(
      await page.evaluate(() =>
        (window as unknown as { camera: { live(): boolean } }).camera.live(),
      ),
    ).toBe(true);
    await page.screenshot({ path: join(output, `${name}-frozen.png`) });
    await freeze(page, false);
    await expect(warning).toHaveCount(0);

    await page.evaluate(() =>
      (window as unknown as { camera: { stop(): void } }).camera.stop(),
    );
    await expect(warning).toHaveText("A câmera parou de enviar imagem.");
    await expect(says).toHaveText("A câmera parou de enviar imagem.");
    await page.screenshot({ path: join(output, `${name}-stopped.png`) });

    // Opened again, the old warning is not there.
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await page.locator("[data-call-camera]").first().click();
    await expect(says).toHaveText(/^Câmera ligada/);
    await expect(warning).toHaveCount(0);
    expect(errors).toEqual([]);
    await context.close();
    console.info(`[camera-warning] ${name}`);
  }
} finally {
  await browser.close();
  await gallery.server.stop(true);
}

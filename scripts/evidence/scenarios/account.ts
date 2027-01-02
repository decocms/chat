// The settings page's own controls, and the lock of this device.
import type { Driver } from "../driver";
import { ORIGIN } from "../server";
import { scenario, see } from "./tools";

const DEVICE = "#device",
  LOCK = `${DEVICE} [role=switch][aria-labelledby="settings-lock"]`,
  SCREEN = "[data-device-lock]";
/** A section counts as seen after one second: wait for it, so its request is always in the step. */
const seen = (t: Driver) => t.page.waitForTimeout(1500);

/**
 * Stands in for the device's Face ID: a passkey needs a domain, and the evidence page is on an address. `answer` says
 * what the person does. It stays over a reload.
 */
async function faceId(t: Driver) {
  await t.page.addInitScript(() => {
    const ask = async () => {
      const answer = sessionStorage.getItem("evidence.face") ?? "yes";
      if (answer === "wait")
        await new Promise<void>((done) =>
          Object.assign(window, { __faceDone: done }),
        );
      if (answer === "no") throw new DOMException("No", "NotAllowedError");
      return {
        type: "public-key",
        id: "AQID",
        rawId: new Uint8Array([1, 2, 3]).buffer,
      } as unknown as Credential;
    };
    navigator.credentials.create = ask;
    navigator.credentials.get = ask;
  });
  return {
    will: (answer: "yes" | "no" | "wait") =>
      t.page.evaluate(
        (value) => sessionStorage.setItem("evidence.face", value),
        answer,
      ),
    done: () =>
      t.page.evaluate(() =>
        (window as unknown as { __faceDone(): void }).__faceDone(),
      ),
  };
}
async function toDevice(t: Driver) {
  await t.open("/settings");
  await t.step("this device", async () => {
    await see(t, LOCK).evaluate((node) =>
      node.scrollIntoView({ block: "center" }),
    );
    await seen(t);
  });
}
const gone = (t: Driver, selector: string) =>
  t.page.locator(`${selector}:visible`).first().waitFor({ state: "hidden" });

export default [
  scenario({
    name: "lock of this device",
    // On a phone the "back" button of the settings behind the lock is now and then not in the accessible tree.
    only: "desktop",
    covers: ["features/account"],
    async run(t) {
      const face = await faceId(t);
      const power = () => t.press(see(t, LOCK));
      const on = (value: boolean) =>
        see(t, `${LOCK}[aria-checked=${value}]:enabled`).waitFor();
      await toDevice(t);
      await face.will("no");
      await t.step("turn it on and say no", async () => {
        await power();
        await see(t, `${DEVICE} [role=alert]`).waitFor();
        await on(false);
      });
      await face.will("wait");
      await t.step("turn it on: it waits", async () => {
        await power();
        await see(t, `${LOCK}:disabled`).waitFor();
      });
      await t.step("it is on", async () => {
        await face.done();
        await on(true);
      });
      await face.will("yes");
      await t.step("open the app again", async () => {
        await t.page.goto(`${ORIGIN}/settings`);
        await see(t, `${SCREEN} button`).waitFor();
        await seen(t);
      });
      await t.step("Escape does not open it", () =>
        t.page.keyboard.press("Escape"),
      );
      await t.step("nor a press outside the button", () =>
        t.phone ? t.page.touchscreen.tap(20, 20) : t.page.mouse.click(20, 20),
      );
      const unlock = () => t.press(see(t, `${SCREEN} button`));
      await face.will("no");
      await t.step("say no", async () => {
        await unlock();
        await see(t, `${SCREEN} [role=alert]`).waitFor();
      });
      await face.will("wait");
      await t.step("unlock: it waits", async () => {
        await unlock();
        await see(t, `${SCREEN} button:disabled`).waitFor();
      });
      await t.step("it opens", async () => {
        await face.done();
        await gone(t, SCREEN);
        await seen(t);
      });
      await t.step("turn it off", async () => {
        await see(t, LOCK).evaluate((node) =>
          node.scrollIntoView({ block: "center" }),
        );
        await power();
        await on(false);
        await seen(t);
      });
    },
  }),
  scenario({
    name: "lock without Face ID",
    covers: ["features/account"],
    async run(t) {
      await t.page.addInitScript(() => {
        Reflect.deleteProperty(window, "PublicKeyCredential");
      });
      await toDevice(t);
      await t.step("locked by another version", async () => {
        await t.page.evaluate(() => localStorage.setItem("vb.lock", "AQID"));
        await t.page.goto(`${ORIGIN}/settings`);
        await see(t, `${SCREEN} [role=alert]`).waitFor();
        await seen(t);
      });
    },
  }),
  scenario({
    name: "my account",
    covers: ["features/account"],
    async run(t) {
      // What the server answers to the next change.
      let status = 0;
      const refuse = async (path: string) =>
        t.page.route(`**/api/me${path}`, (route) =>
          status && route.request().method() === "POST"
            ? route.fulfill({ status, json: { error: "evidence" } })
            : route.fallback(),
        );
      for (const path of [
        "",
        "/avatar",
        "/auto-approve",
        "/notification-level",
      ])
        await refuse(path);
      let sent = false;
      await t.page.route("**/api/me/logins", (route) => {
        if (sent) return route.fallback();
        return route.fulfill({ status: 500, json: { error: "evidence" } });
      });
      const profile = "#profile",
        signIn = `[aria-labelledby="settings-signin"]`;
      await t.open("/settings");
      await t.step("how you sign in did not load", async () => {
        await see(t, `${signIn} [role=alert]`).waitFor();
        await seen(t);
      });
      await t.step("read it again", async () => {
        sent = true;
        await t.press(see(t, `${signIn} button`));
        await see(t, `${signIn} li`).waitFor();
        await seen(t);
      });
      const name = () => see(t, "#account-name");
      await t.step("write a name", () => name().fill("Ana de Lima"));
      status = 400;
      await t.step("the server refuses it", async () => {
        await t.page.keyboard.press("Enter");
        await see(t, `${profile} > div > [role=alert]`).waitFor();
      });
      status = 500;
      const unsure = `${profile} > div > [role=alert] button`;
      await t.step("nobody knows if it saved", async () => {
        await t.press(see(t, `${profile} form button[type=submit]`));
        await see(t, unsure).waitFor();
      });
      await t.step("refresh", async () => {
        await t.press(see(t, unsure));
        await seen(t);
      });
      await t.step("try again", async () => {
        await t.press(t.page.locator(`${unsure}:visible`).last());
        await gone(t, unsure);
      });
      const photo = async (file: string, mimeType: string, body: string) => {
        const wait = t.page.waitForEvent("filechooser");
        await t.press(see(t, `${profile} [data-image-picker]`));
        await (
          await wait
        ).setFiles({
          name: file,
          mimeType,
          buffer: Buffer.from(body, "base64"),
        });
      };
      status = 413;
      await t.step("a photo that is too big", async () => {
        await photo(
          "foto.png",
          "image/png",
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
        );
        await see(t, `${profile} > div > [role=alert]`).waitFor();
      });
      const center = (selector: string) =>
        see(t, selector).evaluate((node) =>
          node.scrollIntoView({ block: "center" }),
        );
      const themes = '[aria-labelledby="settings-theme"]';
      for (const [place, theme] of [
        "the light theme",
        "the dark theme",
      ].entries())
        await t.step(theme, async () => {
          await center(themes);
          await t.press(
            t.page.locator(`${themes} button:visible`).nth(place + 1),
          );
          await seen(t);
        });
      const other =
        '[aria-labelledby="settings-language"] button[data-state=off]';
      for (const step of ["the other language", "and back"])
        await t.step(step, async () => {
          await t.press(see(t, other));
          await seen(t);
        });
      const level = "[data-notification-level]",
        choose = async (place: number) => {
          await t.press(see(t, level));
          await t.press(t.page.locator('[role="option"]:visible').nth(place));
        };
      status = 500;
      await t.step("the level is not saved", async () => {
        await center(level);
        await choose(2);
        await see(
          t,
          "[data-notification-level-setting] [role=alert]",
        ).waitFor();
        await seen(t);
      });
      status = 0;
      await t.step("the level", async () => {
        await choose(1);
        await see(t, `${level}:enabled`).waitFor();
        await gone(t, "[data-notification-level-setting] [role=alert]");
      });
      const approve = "[data-auto-approve-setting]";
      status = 500;
      await t.step("approve all is not saved", async () => {
        await t.press(see(t, `${approve} [role=switch]`));
        await see(t, `${approve} [role=alert]`).waitFor();
      });
      status = 0;
      await t.step("approve all", async () => {
        await t.press(see(t, `${approve} [role=switch]`));
        await gone(t, `${approve} [role=alert]`);
        await see(t, `${approve} [role=switch]:enabled`).waitFor();
      });
      await t.step("the archived rooms", async () => {
        await t.press(
          see(t, `${approve} ~ div button:not([data-notification-level])`),
        );
        await seen(t);
      });
    },
  }),
];

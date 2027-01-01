// What comes into a room from outside (webhooks), and what a person sends to the team that makes the app (feedback).
import type { Driver } from "../driver";
import { hold, scenario, see } from "./tools";

type Row = Record<string, unknown>;
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const picture = (name = "foto.png") => ({
  name,
  mimeType: "image/png",
  buffer: PNG,
});

/** A webhook's address has a secret that is new in each run: it is always the same one here. */
async function knownAddresses(t: Driver) {
  let turned = 0;
  await t.page.route("**/hooks**", async (route) => {
    const response = await t.forward(route);
    const body = (await response.json().catch(() => null)) as
      (Row & { hooks?: Row[] }) | null;
    if (/\/rotate$/.test(route.request().url())) turned++;
    const known = (hook: Row): Row =>
      typeof hook.url === "string"
        ? { ...hook, url: `https://chat.example.test/hook/secret-${turned}` }
        : hook;
    await route.fulfill({
      status: response.status,
      json: body?.hooks
        ? { ...body, hooks: body.hooks.map(known) }
        : body && known(body),
    });
  });
}
/** The next request with this method is refused. */
async function refuse(t: Driver, path: string, method: string) {
  await t.page.route(
    path,
    (route) =>
      route.request().method() === method
        ? route.fulfill({ status: 500, json: { error: "no" } })
        : route.fallback(),
    { times: 1 },
  );
}

export default [
  scenario({
    name: "webhooks",
    covers: ["features/hooks"],
    async run(t) {
      const { site, threads } = t.world;
      await knownAddresses(t);
      const dialog = "[data-hooks]";
      if (t.phone) {
        await t.open(`/b/${site}?t=${threads.prices}`, "a thread");
        await t.step("the room's threads", async () => {
          await t.press(see(t, '[data-phone-thread-item="threads"]'));
          await see(t, "[data-inbox-row]").waitFor();
        });
        await t.step("the menu of a thread", async () => {
          await hold(t, see(t, "[data-inbox-row]"));
          await see(t, "[data-thread-menu-rename]").waitFor();
        });
        await t.step("no webhook yet", async () => {
          await t.press(
            t.page.getByRole("menuitem", { name: "Webhooks" }).first(),
          );
          await see(t, `${dialog} [data-hook-new]`).waitFor();
        });
      } else {
        await t.open(`/b/${site}`);
        await t.step("no webhook yet", async () => {
          await see(t, "[data-main-hooks]").click();
          await see(t, `${dialog} [data-hook-new]`).waitFor();
        });
      }
      const alert = () => see(t, `${dialog} [role=alert]`);
      await refuse(t, "**/hooks", "POST");
      await t.step("the server does not make it", async () => {
        await t.press(see(t, "[data-hook-new]"));
        await alert().waitFor();
      });
      await t.step("make one", async () => {
        await t.press(see(t, "[data-hook-new]"));
        await see(t, "[data-hook-card]").waitFor();
      });
      await t.step("give it a name", async () => {
        await see(t, "[data-hook-name]").fill("Loja");
        await t.page.keyboard.press("Enter");
        await see(t, '[data-hook-toggle]:has-text("Loja")').waitFor();
      });
      await t.step("a file that is not a picture", async () => {
        const choose = t.page.waitForEvent("filechooser");
        await t.press(see(t, "[data-hook-image]"));
        await (
          await choose
        ).setFiles({
          name: "nota.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("x"),
        });
        await alert().waitFor();
      });
      await t.step("a picture", async () => {
        const choose = t.page.waitForEvent("filechooser");
        await t.press(see(t, "[data-hook-image]"));
        await (await choose).setFiles(picture());
        await see(t, "[data-hook-image-remove]").waitFor();
      });
      await t.step("no picture", async () => {
        await t.press(see(t, "[data-hook-image-remove]"));
        await t.page
          .locator("[data-hook-image-remove]:visible")
          .waitFor({ state: "hidden" });
      });
      await t.step("its notifications", async () => {
        await t.press(see(t, "[data-hook-notify]"));
        await see(t, "[role=option]").waitFor();
      });
      await t.step("unread, with no push", async () => {
        const option = t.page.locator("[role=option]:visible").nth(1);
        // What just came up takes no press for a moment.
        await t.page.keyboard.press("Home");
        await t.page.keyboard.press("ArrowDown");
        await t.page.keyboard.press("Enter");
        await option.waitFor({ state: "hidden" });
      });
      await t.step("copy its address", async () => {
        await t.press(see(t, "[data-hook-copy]"));
        await see(
          t,
          ':is([aria-label="Copiado"], [aria-label="Copied"])[data-hook-copy]',
        ).waitFor();
      });
      await t.step("the check goes away", () =>
        see(t, '[data-hook-copy][aria-label$="URL"]').waitFor(),
      );
      const confirm = (name: RegExp) =>
        t.page.getByRole("alertdialog").getByRole("button", { name }).last();
      await t.step("a new address", () =>
        t.press(see(t, "[data-hook-rotate]")),
      );
      await t.step("yes, a new one", async () => {
        await t.press(confirm(/^(Girar|Rotate)/));
        await see(t, '[data-hook-url]:has-text("secret-1")').waitFor();
      });
      await t.step("close the card", async () => {
        await t.press(see(t, "[data-hook-toggle]"));
        await t.page
          .locator("[data-hook-card]:visible")
          .waitFor({ state: "hidden" });
      });
      if (!t.phone) {
        await t.step("one that opens threads", async () => {
          await see(t, "[data-hook-new-room]").click();
          await see(t, "[data-hook-wake]").waitFor();
        });
        await t.step("it wakes the agents", async () => {
          await see(t, "[data-hook-wake]").click();
          await see(t, "[data-hook-wake][aria-checked=true]").waitFor();
        });
      } else
        await t.step("open the card", async () => {
          await t.press(see(t, "[data-hook-toggle]"));
          await see(t, "[data-hook-card]").waitFor();
        });
      await t.step("take it away", () => t.press(see(t, "[data-hook-revoke]")));
      await t.step("yes, take it away", async () => {
        const rows = t.page.locator("[data-hook]:visible"),
          before = await rows.count();
        await t.press(confirm(/^(Revogar|Revoke)/));
        await rows.nth(before - 1).waitFor({ state: "hidden" });
      });
    },
  }),
  scenario({
    name: "webhooks that do not load",
    only: "desktop",
    covers: ["features/hooks"],
    async run(t) {
      await refuse(t, "**/hooks", "GET");
      await t.open(`/b/${t.world.site}`);
      await t.step("the list does not come", async () => {
        await see(t, "[data-main-hooks]").click();
        await see(t, "[data-hooks] [role=alert]").waitFor();
      });
      await t.step("try again", async () => {
        await see(t, "[data-hooks] [role=alert] button").click();
        await see(t, "[data-hooks] [data-hook-new]").waitFor();
      });
      await t.step("close", async () => {
        await t.page.keyboard.press("Escape");
        await t.page
          .locator("[data-hooks]:visible")
          .waitFor({ state: "hidden" });
      });
    },
  }),
  scenario({
    name: "feedback and news",
    // The "?" with its menu is in the rail, which a phone does not have.
    only: "desktop",
    covers: ["features/feedback"],
    async run(t) {
      await t.page.route("**/auth/app", (route) =>
        route.fulfill({
          json: {
            version: "1.11.222",
            tag: "v1.11.222",
            assets: {},
            notes: [
              {
                version: "1.11.222",
                pt: ["Links de sala abrem no app"],
                en: ["Room links open in the app"],
              },
            ],
          },
        }),
      );
      const menu = (item: string) => async () => {
        await see(t, '[data-tour="guide"]').click();
        await see(t, item).waitFor();
        await see(t, item).click();
      };
      const form = "[data-feedback-form]",
        file = (...files: ReturnType<typeof picture>[]) =>
          t.page.locator("[data-feedback-file]").setInputFiles(files),
        gone = (selector: string) =>
          t.page.locator(`${selector}:visible`).waitFor({ state: "hidden" });
      await t.open(`/b/${t.world.site}`);
      await t.step("the news", async () => {
        await menu("[data-guide-news]")();
        await see(t, "[data-news] li").waitFor();
      });
      await t.step("close the news", async () => {
        await see(t, "[data-news] button").click();
        await gone("[data-news]");
      });
      await t.step("write feedback", async () => {
        await menu("[data-guide-feedback]")();
        await see(t, form).waitFor();
      });
      for (const kind of [1, 2, 0])
        await t.step(`kind ${kind + 1}`, () =>
          t.page.locator(`${form} [role=radio]:visible`).nth(kind).click(),
        );
      await t.step("the text", () =>
        see(t, `${form} textarea`).fill("O menu fecha sozinho."),
      );
      // What this answers decides if the file is kept. The app's own storage is not what this compares.
      let upload = 500;
      await t.page.route("**/api/feedback/files**", (route) =>
        upload === 200
          ? route.fallback()
          : route.fulfill({ status: upload, json: { error: "no" } }),
      );
      await t.step("a picture that does not go", async () => {
        await file(picture());
        await see(t, `${form} [data-feedback-attachment]`).waitFor();
      });
      await t.step("take it out", async () => {
        await see(t, `${form} [data-feedback-attachment] button`).click();
        await gone(`${form} [data-feedback-attachment]`);
      });
      upload = 200;
      await t.step("a picture that goes", async () => {
        await file(picture());
        await see(t, `${form} button[type=submit]:enabled`).waitFor();
      });
      await t.step("not a picture", async () => {
        await file({ ...picture("nota.txt"), mimeType: "text/plain" });
        await see(t, `${form} [role=alert]`).waitFor();
      });
      await t.step("with no version and system", () =>
        see(t, `${form} [role=checkbox]`).click(),
      );
      await refuse(t, "**/api/feedback", "POST");
      await t.step("it does not go", async () => {
        await see(t, `${form} button[type=submit]`).click();
        await see(t, `${form} [role=alert]`).waitFor();
      });
      await t.step("send it again", async () => {
        await see(t, `${form} button[type=submit]`).click();
        await see(t, "[data-feedback-sent]").waitFor();
      });
      await t.step("see it in the chat", async () => {
        await t.page.getByRole("dialog").getByRole("button").first().click();
        await gone("[data-feedback-sent]");
      });
    },
  }),
];

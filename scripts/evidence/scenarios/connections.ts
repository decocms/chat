// What comes into a room from outside (webhooks), and what a person sends to the team that makes the app (feedback).
import type { Driver } from "../driver";
import { hold, openPane, scenario, see } from "./tools";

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

/** Presses a copy button and waits for its check. The check goes after 2 seconds, which is about as long as the picture
 *  of the step takes, so here it stays for 6. */
async function copies(t: Driver, button: string) {
  await t.page.evaluate(() => {
    const real = window.setTimeout.bind(window);
    Object.assign(window, {
      realTimeout: window.setTimeout,
      setTimeout: (run: () => void, ms?: number) =>
        real(run, ms === 2000 ? 6000 : ms),
    });
  });
  await t.press(see(t, button));
  await see(
    t,
    `:is([aria-label="Copiado"], [aria-label="Copied"])${button}`,
  ).waitFor();
  await t.page.evaluate(() => {
    const { realTimeout } = window as unknown as {
      realTimeout: typeof window.setTimeout;
    };
    window.setTimeout = realTimeout;
  });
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
      await t.step("copy its address", () => copies(t, "[data-hook-copy]"));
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
    name: "bots of a room",
    covers: ["features/hooks"],
    async run(t) {
      // The secrets are new in each run. Here they are always the same.
      await t.page.route("**/bots", async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        const response = await t.forward(route),
          body = (await response.json().catch(() => null)) as Row | null;
        await route.fulfill({
          status: response.status,
          json: body && {
            ...body,
            ...(body.token ? { token: "token-1" } : {}),
            ...(body.signing_secret ? { signing_secret: "secret-1" } : {}),
          },
        });
      });
      const section = "[data-bots]",
        dialog = "[data-bot-dialog]",
        gone = (selector: string) =>
          t.page.locator(`${selector}:visible`).waitFor({ state: "hidden" }),
        // The note about privacy is an alert too, and it is always there.
        problem = "[role=alert]:not([data-bot-privacy])",
        alert = (where: string) => see(t, `${where} ${problem}`).waitFor(),
        submit = () => t.press(see(t, "[data-bot-submit]")),
        confirm = () =>
          t.press(
            t.page
              .getByRole("alertdialog")
              .getByRole("button", { name: /^(Remover|Remove)/ })
              .last(),
          ),
        choose = async (button: string, file: ReturnType<typeof picture>) => {
          const chooser = t.page.waitForEvent("filechooser");
          await t.press(see(t, button));
          await (await chooser).setFiles(file);
        },
        note = { ...picture("nota.txt"), mimeType: "text/plain" };
      await refuse(t, "**/bots", "GET");
      await t.open(`/b/${t.world.site}`);
      await t.step("the bots do not come", async () => {
        await openPane(t, "people");
        await see(t, `${section} [role=status]`).waitFor();
      });
      await t.step("try again", async () => {
        await t.press(see(t, `${section} [role=status] button`));
        await gone(`${section} [role=status]`);
      });
      await t.step("add a bot", async () => {
        await t.press(see(t, "[data-bot-add]"));
        await see(t, dialog).waitFor();
      });
      await t.step("no name", async () => {
        await submit();
        await alert(dialog);
      });
      await t.step("an address that is not https", async () => {
        await see(t, "[data-bot-name]").fill("Loja");
        await see(t, "[data-bot-url]").fill("http://loja.example.test/deco");
        await submit();
        await alert(dialog);
      });
      await t.step("a file that is not a picture", async () => {
        await see(t, "[data-bot-url]").fill("https://loja.example.test/deco");
        await choose("[data-bot-pick]", note);
        await alert(dialog);
      });
      await t.step("its picture", async () => {
        await choose("[data-bot-pick]", picture());
        await see(t, "[data-bot-picked]").waitFor();
      });
      await refuse(t, "**/bots", "POST");
      await t.step("the server does not add it", async () => {
        await submit();
        await alert(dialog);
      });
      await t.step("the new bot and its secrets", async () => {
        await submit();
        await see(t, "[data-bot-made]").waitFor();
      });
      await t.step("copy the token", () => copies(t, "[data-bot-copy=token]"));
      await t.step("the check goes away", () =>
        see(
          t,
          ':is([aria-label="Copiar"], [aria-label="Copy"])[data-bot-copy=token]',
        ).waitFor(),
      );
      await t.step("done", async () => {
        await t.press(see(t, "[data-bot-done]"));
        await gone(dialog);
        await see(t, "[data-bot-image-remove]").waitFor();
      });
      await t.step("it wakes agents", async () => {
        await t.press(see(t, "[data-bot-wake]"));
        await see(t, "[data-bot-wake][aria-checked=true]").waitFor();
      });
      await refuse(t, "**/bots/*", "PATCH");
      await t.step("the switch is not saved", async () => {
        await t.press(see(t, "[data-bot-wake]"));
        await alert(section);
      });
      await refuse(t, "**/bots/*/avatar", "DELETE");
      await t.step("its picture stays", async () => {
        await t.press(see(t, "[data-bot-image-remove]"));
        await alert(section);
      });
      await t.step("no picture", async () => {
        await t.press(see(t, "[data-bot-image-remove]"));
        await gone("[data-bot-image-remove]");
      });
      await t.step("a note is not its picture", async () => {
        await choose("[data-bot-image]", note);
        await alert(section);
      });
      await t.step("another picture", async () => {
        await choose("[data-bot-image]", picture("outra.png"));
        await see(t, "[data-bot-image-remove]").waitFor();
      });
      await t.step("take it away, or not", async () => {
        await t.press(see(t, "[data-bot-remove]"));
        await t.page.getByRole("alertdialog").waitFor();
      });
      await t.step("not now", async () => {
        await t.page.keyboard.press("Escape");
        await t.page.getByRole("alertdialog").waitFor({ state: "hidden" });
      });
      await refuse(t, "**/bots/*", "DELETE");
      await t.step("the server keeps it", async () => {
        await t.press(see(t, "[data-bot-remove]"));
        await confirm();
        await alert(section);
      });
      await t.step("yes, take it away", async () => {
        await t.press(see(t, "[data-bot-remove]"));
        await confirm();
        await gone("[data-bot]");
      });
    },
  }),
  scenario({
    name: "a bot that you have",
    covers: ["features/hooks"],
    async run(t) {
      const dialog = "[data-bot-dialog]",
        // The note about privacy is an alert too, and it is always there.
        problem = "[role=alert]:not([data-bot-privacy])",
        gone = (selector: string) =>
          t.page.locator(`${selector}:visible`).waitFor({ state: "hidden" }),
        alert = (where: string) => see(t, `${where} ${problem}`).waitFor(),
        submit = () => t.press(see(t, "[data-bot-submit]"));
      await t.open(`/b/${t.world.site}`);
      await openPane(t, "people");
      const mine = (bots: Row[]) =>
        t.page.route(
          "**/api/me/bots",
          (route) => route.fulfill({ json: { bots } }),
          { times: 1 },
        );
      await refuse(t, "**/api/me/bots", "GET");
      await t.step("your bots do not come", async () => {
        await t.press(see(t, "[data-bot-add]"));
        await t.press(see(t, "[data-bot-mode-existing]"));
        await alert(dialog);
      });
      await mine([]);
      await t.step("you have no other bot", async () => {
        await t.press(see(t, "[data-bot-mode-new]"));
        await t.press(see(t, "[data-bot-mode-existing]"));
        await gone(`${dialog} ${problem}`);
        await see(t, "[data-bot-none]").waitFor();
      });
      await mine(
        ["Alertas", "Deploy"].map((name) => ({
          id: `bot-${name}`,
          name,
          avatar_url: null,
          rooms: [{ room: "aaaaaaaaaaaa", title: "Plantão", status: "active" }],
        })),
      );
      await t.step("your bots", async () => {
        await t.press(see(t, "[data-bot-mode-new]"));
        await t.press(see(t, "[data-bot-mode-existing]"));
        await see(t, "[data-bot-choice]").waitFor();
      });
      await t.step("none is chosen", async () => {
        await submit();
        await alert(dialog);
      });
      await t.step("choose one", async () => {
        await t.press(t.page.locator("[data-bot-choice]:visible").nth(1));
        await see(t, "[data-bot-choice][aria-pressed=true]").waitFor();
      });
      await t.step("the server does not know it", async () => {
        await submit();
        await alert(dialog);
      });
      await t.step("by its token", async () => {
        await t.press(see(t, "[data-bot-token-toggle]"));
        await see(t, "[data-bot-token]").waitFor();
      });
      await t.step("no id and no token", async () => {
        await submit();
        await alert(dialog);
      });
      await t.step("a wrong token", async () => {
        await see(t, "[data-bot-token-id]").fill("bot-x");
        await see(t, "[data-bot-token]").fill("no");
        await submit();
        await see(t, "[data-bot-submit]:enabled").waitFor();
      });
      await t.step("close", async () => {
        await t.page.keyboard.press("Escape");
        await gone(dialog);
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

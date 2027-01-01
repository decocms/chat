// The triage's "Responder" (TriageFocus, R) in the built gallery's triage fixture (web/dev/gallery/TriageFixture.svelte,
// `?probe=triage`): the reply field is the room's composer, so `@` opens the room's @ list and a pick inserts its
// mention, and a sent reply shows at once at the end of the thread's preview, dimmed with "enviando…", until the
// thread's copy takes its place and the item gets "respondida" (Pamela, deco.chat thread 2ab5c1c0, m7815 and m7825).
// A refused reply stays there as "Não enviada", with "Tentar de novo" and "Apagar". It saves the screens at 1440 and 390 px, dark
// first. Run `bun run build:gallery` first.
//   bun scripts/triage-reply-browser.ts
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { chromium, expect as baseExpect, type Page } from "@playwright/test";
import { galleryPath, serveBuiltGallery } from "./browser-static-gallery";

const expect = baseExpect.configure({ timeout: 15_000 });
const output =
  process.env.TEST_OUTPUT_DIR ??
  resolve(import.meta.dirname, "../.screens/triage-reply");
await mkdir(output, { recursive: true });
const gallery = await serveBuiltGallery(
  process.env.TEST_GALLERY_ROOT ??
    resolve(import.meta.dirname, "../dist-gallery"),
);
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const shot = async (page: Page, name: string) => {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(output, name) });
  console.info(`[triage-reply] ${name}`);
};

try {
  for (const theme of ["dark", "light"] as const)
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
    ] as const) {
      const phone = width < 768;
      const tag = `${theme}-${width}`;
      console.info(`[triage-reply] ${tag}`);
      const context = await browser.newContext({
        viewport: { width, height },
        locale: "pt-BR",
        colorScheme: theme,
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(
        `${gallery.base}${galleryPath}?probe=triage&theme=${theme}&reply=wait`,
      );
      await page.locator("[data-brief-triage]").first().click();
      const focus = page.locator("[data-triage-focus]");
      await expect(focus).toBeVisible();
      const item = await focus
        .locator("[data-triage-item]")
        .first()
        .getAttribute("data-triage-item");
      assert.equal(item, "r1/t1", "the triage starts on the first need");
      // The thread's messages are in; R opens the reply: the room's composer.
      await expect(focus.locator("[data-triage-thread]").first()).toBeVisible();
      await focus.locator('[data-triage-key="R"]').first().click();
      const field = focus.locator(
        "[data-triage-composer] [data-composer] textarea",
      );
      await expect(field).toBeFocused();

      // @ opens the room's @ list (its members), as in the room.
      await field.pressSequentially("Fechado, @bi");
      const option = focus.getByRole("option", { name: /Bia Souza/ });
      await expect(option).toBeVisible();
      await shot(page, `triage-reply-mention-${tag}.png`);
      await page.keyboard.press("Enter");
      // The pick is the room's mention, as the room composer inserts it: a link to Bia by her id (mentionInsert).
      await expect(field).toHaveValue(/\[@bia\]\([^)]*\/u\/u-bia\)/);
      await field.pressSequentially("pode seguir com o Pix.");

      // Enter sends (a phone: the send button, as in the room): at once, the reply is at the end of the thread, dimmed
      // with "enviando…"; the server has not answered yet (?reply=wait).
      if (phone)
        await focus
          .locator("[data-triage-composer] [data-composer-send]")
          .click();
      else await field.press("Enter");
      const thread = focus.locator("[data-triage-thread]").first();
      const sending = thread.locator('[data-outgoing="sending"]');
      await expect(sending).toBeInViewport();
      await expect(sending).toContainText("pode seguir com o Pix.");
      await expect(sending).toContainText("@bia");
      await expect(
        thread.locator('[data-outgoing-status="sending"]'),
      ).toBeVisible();
      // Its other actions wait, and the item is still on screen.
      await expect(focus.locator("[data-triage-saving]")).toHaveCount(1);
      await shot(page, `triage-reply-sending-${tag}.png`);

      // The room takes it: the thread's copy (the same client_id) takes the row's place, and the item gets its stamp.
      await page.evaluate(() =>
        (window as unknown as { __triageReply: () => void }).__triageReply(),
      );
      await expect(thread.locator("[data-outgoing]")).toHaveCount(0);
      await expect(
        thread.locator("[data-chat-message]", {
          hasText: "pode seguir com o Pix.",
        }),
      ).toBeInViewport();
      await expect(
        focus.locator('[data-triage-stamp="replied"]'),
      ).toBeVisible();
      await shot(page, `triage-reply-sent-${tag}.png`);
      // Then on to the next item ("Enter sends and goes on").
      await expect(
        focus.locator('[data-triage-item="r1/t2"]').first(),
      ).toBeVisible();
      assert.deepEqual(errors, [], `page errors (${tag})`);
      await context.close();
    }

  // A refused reply stays in the thread as "Não enviada", with "Tentar de novo" and "Apagar", as in the room; no stamp.
  // No row moves from "enviando…" to "Não enviada", to the retry, to the thread's copy.
  for (const theme of ["dark", "light"] as const)
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
    ] as const) {
      const phone = width < 768;
      const tag = `${theme}-${width}`;
      console.info(`[triage-reply] refused ${tag}`);
      const context = await browser.newContext({
        viewport: { width, height },
        locale: "pt-BR",
        colorScheme: theme,
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const focus = page.locator("[data-triage-focus]");
      const thread = focus.locator("[data-triage-thread]").first();
      const status = (name: string) =>
        thread.locator(`[data-outgoing-status="${name}"]`);
      const sends = () =>
        page.evaluate(
          () =>
            (window as unknown as { __triageSends: string[] }).__triageSends,
        );
      const answer = () =>
        page.evaluate(() =>
          (window as unknown as { __triageReply: () => void }).__triageReply(),
        );
      /** The place of each row in the thread, and the thread's height. */
      const places = () =>
        thread.evaluate((box) => {
          const top = box.getBoundingClientRect().top;
          return [
            box.scrollHeight,
            ...[...box.querySelectorAll("article")].map((row) =>
              Math.round(row.getBoundingClientRect().top - top),
            ),
          ];
        });
      const reply = async (mode: string) => {
        await page.goto(
          `${gallery.base}${galleryPath}?probe=triage&theme=${theme}&reply=${mode}`,
        );
        await page.locator("[data-brief-triage]").first().click();
        await focus.locator('[data-triage-key="R"]').first().click();
        const field = focus.locator(
          "[data-triage-composer] [data-composer] textarea",
        );
        await field.pressSequentially("Pode seguir.");
        if (phone)
          await focus
            .locator("[data-triage-composer] [data-composer-send]")
            .click();
        else await field.press("Enter");
      };

      await reply("retry");
      await expect(status("failed")).toContainText("Não enviada");
      await expect(thread.locator("[data-outgoing-retry]")).toBeInViewport();
      await expect(thread.locator("[data-outgoing-discard]")).toBeInViewport();
      await expect(focus.locator("[data-triage-stamp]")).toHaveCount(0);
      await shot(page, `triage-reply-failed-${tag}.png`);
      const refused = await places();
      // "Tentar de novo" sends the same message once more.
      await thread.locator("[data-outgoing-retry]").click();
      await expect(status("sending")).toBeVisible();
      assert.deepEqual(await places(), refused, `the retry moved a row ${tag}`);
      const ids = await sends();
      assert.equal(ids.length, 2, "one request for the retry");
      assert.equal(ids[0], ids[1], "the retry has the same client_id");
      await answer();
      await expect(thread.locator("[data-outgoing]")).toHaveCount(0);
      assert.deepEqual(await places(), refused, `the copy moved a row ${tag}`);

      // "Apagar" removes the row and sends nothing.
      await reply("fail");
      await expect(status("failed")).toBeVisible();
      await thread.locator("[data-outgoing-discard]").click();
      await expect(thread.locator("[data-outgoing]")).toHaveCount(0);
      assert.equal((await sends()).length, 1, "a discard sends nothing");
      assert.deepEqual(errors, [], `page errors (refused ${tag})`);
      await context.close();
    }
  console.info("[triage-reply] ok");
} finally {
  await browser.close();
  gallery.server.stop(true);
}

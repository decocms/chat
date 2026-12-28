// A room gives the composer its props again at each update, also when nothing in them changed. An effect that acts in
// its cleanup must not run for that (the slot ended the field's error, #1698). The real composer is mounted in the
// gallery (web/dev/gallery/ComposerPropsFixture.svelte); design-system-browser.ts runs this with `--gallery-only`.
import assert from "node:assert/strict";
import { expect, type BrowserContext } from "@playwright/test";

type Fixture = { composerProps: { again(): void; sent: string[] } };

export async function auditComposerProps(context: BrowserContext, url: string) {
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const slot = page.locator("[data-composer-slot]"),
    title = slot.locator("[data-slot-title] span:visible"),
    note = slot.locator("[data-slot-note]"),
    button = (key: string) => slot.locator(`[data-slot-action="${key}"]`);
  const open = async (ask: boolean) => {
    await page.goto(`${url}?probe=composer-props&ask=${ask ? 1 : 0}`);
    await slot.waitFor();
    await page.waitForTimeout(500);
  };
  /** Twenty updates of the room, each one drawn. */
  const again = () =>
    page.evaluate(async () => {
      for (let i = 0; i < 20; i++) {
        (window as unknown as Fixture).composerProps.again();
        await new Promise((done) => requestAnimationFrame(done));
      }
    });
  const sent = () =>
    page.evaluate(() => (window as unknown as Fixture).composerProps.sent);

  // An error of the field while you write the answer: it stays for its time, and it ends.
  await open(true);
  await button("open").click();
  await page.waitForTimeout(500);
  await page.locator('[data-ask-option="2"]').click();
  await expect(button("back")).toBeVisible();
  await page.locator('[data-composer] input[type="file"]').setInputFiles({
    name: "grande.bin",
    mimeType: "application/octet-stream",
    buffer: Buffer.alloc(10 * 1024 * 1024 + 1),
  });
  await expect(note).toHaveText("Arquivo grande demais.", { timeout: 3_000 });
  await again();
  await expect(note).toHaveText("Arquivo grande demais.", { timeout: 1_000 });
  await expect(note).toHaveCount(0, { timeout: 15_000 });

  // "Tentar de novo" of a close that failed stays, and it works. The first 400 ms do not start again.
  await open(true);
  await slot.locator("[data-slot-close]").click();
  await expect(title).toHaveText("Não deu para fechar.");
  await page.waitForTimeout(500);
  await again();
  await expect(title).toHaveText("Não deu para fechar.");
  await button("result").click();
  await expect.poll(sent).toEqual(["ask.dismiss", "ask.dismiss"]);

  // "Desfazer" stays, and nothing goes to the server before its time.
  await open(false);
  await button("done").click();
  await expect(title).toHaveText("Feito");
  await page.waitForTimeout(500);
  await again();
  await expect(title).toHaveText("Feito");
  assert.deepEqual(await sent(), [], "Feito went before its time");
  await button("result").click();
  await expect(button("done")).toBeVisible();
  assert.deepEqual(await sent(), [], "Desfazer sent it");

  assert.deepEqual(errors, []);
  await page.close();
  console.log("PASS composer: the same props again end nothing in the slot");
}

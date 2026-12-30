// The continuous triage (deco.chat room b1e9be13fb69, thread 1bc9d93e; Pamela: "fila contínua mesmo") in the built
// gallery's triage fixture (web/dev/gallery/TriageFixture.svelte, `?probe=triage`): the top says "Feito hoje: N · N
// esperando"; a thread that got a new answer after you acted on it comes back next, with "voltou: nova resposta", and a
// new one joins the queue; each action has 5 s of "Desfazer" (Z), and a refused one says "Não deu para desfazer.";
// Esc goes back to the summary with "Continuar triagem"; "N dispensadas · ver" lists today's with "Trazer de volta";
// the end is the real "Tudo em dia" with Dex. It saves the screens at 1440 and 360 px, dark and light. Run
// `bun run build:gallery` first.
//   bun scripts/triage-continuous-browser.ts
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium, expect as baseExpect, type Page } from "@playwright/test";
import { galleryPath, serveBuiltGallery } from "./browser-static-gallery";

const expect = baseExpect.configure({ timeout: 15_000 });
const output =
  process.env.TEST_OUTPUT_DIR ??
  resolve(import.meta.dirname, "../.screens/triage-continuous");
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
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(output, name) });
  console.info(`[triage-continuous] ${name}`);
};

try {
  for (const theme of ["dark", "light"] as const)
    for (const [width, height] of [
      [1440, 900],
      [360, 780],
    ] as const) {
      const phone = width < 768;
      const tag = `${theme}-${width}`;
      console.info(`[triage-continuous] ${tag}`);
      const context = await browser.newContext({
        viewport: { width, height },
        locale: "pt-BR",
        colorScheme: theme,
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
      });
      const errors: string[] = [];
      const open = async (query: string) => {
        const page = await context.newPage();
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto(
          `${gallery.base}${galleryPath}?probe=triage&theme=${theme}${query}`,
        );
        await page.locator("[data-smart-brief]").waitFor();
        return page;
      };

      // 1. The queue: "Feito hoje" and "esperando" on top; E, its "Desfazer"; then the summary built again brings the
      // first thread back (a new answer) and a new one, next.
      let page = await open("&arrive=1");
      await page.locator("[data-brief-triage]").first().click();
      const focus = page.locator("[data-triage-focus]");
      const position = focus.locator("[data-triage-position]");
      await expect(position).toHaveText(/Feito hoje: 0\s*·\s*11 esperando/);
      const first = await focus
        .locator("[data-triage-item]")
        .first()
        .getAttribute("data-triage-item");
      await shot(page, `triage-continuous-queue-${tag}.png`);
      await page.keyboard.press("e");
      const undo = page.locator("[data-brief-undo]");
      await expect(undo).toHaveAttribute("data-brief-undo", "ready");
      await expect(undo).toContainText("Concluída");
      await expect(position).toHaveText(/Feito hoje: 1\s*·/);
      await shot(page, `triage-continuous-undo-${tag}.png`);
      // The 5 s end by themselves; meanwhile the summary was built again: one came back, one is new.
      await expect(undo).toHaveCount(0, { timeout: 8_000 });
      await expect(position).toHaveText(/Feito hoje: 1\s*·\s*12 esperando/);
      await page.keyboard.press("j");
      const item = focus.locator("[data-triage-item]").first();
      await expect(item).toHaveAttribute("data-triage-item", first!);
      await expect(item.locator('[data-triage-back="answer"]')).toContainText(
        "voltou: nova resposta",
      );
      await expect(item.locator("[data-triage-stamp]")).toHaveCount(0);
      await shot(page, `triage-continuous-back-${tag}.png`);
      await page.keyboard.press("j");
      await expect(item).toHaveAttribute("data-triage-item", "r2/t14");

      // 2. Z takes the last action back: the item is open again, on screen.
      await page.keyboard.press("d");
      await expect(undo).toHaveAttribute("data-brief-undo", "ready");
      await expect(item).not.toHaveAttribute("data-triage-item", "r2/t14");
      await page.keyboard.press("z");
      await expect(undo).toHaveCount(0);
      await expect(item).toHaveAttribute("data-triage-item", "r2/t14");
      await expect(item.locator("[data-triage-stamp]")).toHaveCount(0);
      await expect(position).toHaveText(/Feito hoje: 1\s*·\s*12 esperando/);

      // 3. Esc: the summary, "Continuar triagem" with what you did today.
      await page.keyboard.press("Escape");
      await expect(focus).toHaveCount(0);
      const cta = page.locator("[data-brief-cta]");
      await expect(cta.locator('[data-brief-triage="continue"]')).toContainText(
        "Continuar triagem",
      );
      await expect(cta).toContainText(/Feito hoje: 1\s*·\s*12 esperando/);
      await shot(page, `triage-continuous-continue-${tag}.png`);
      await page.close();

      // 4. A way back that does not go: "Não deu para desfazer." with "Tentar de novo".
      page = await open("&undo=fail");
      await page.locator("[data-brief-triage]").first().click();
      await page.keyboard.press("e");
      const undo2 = page.locator("[data-brief-undo]");
      await expect(undo2).toHaveAttribute("data-brief-undo", "ready");
      await page.keyboard.press("z");
      await expect(undo2).toHaveAttribute("data-brief-undo", "failed");
      await expect(undo2).toContainText("Não deu para desfazer.");
      await expect(undo2.locator("[data-brief-undo-retry]")).toBeVisible();
      await shot(page, `triage-continuous-undo-fail-${tag}.png`);
      await page.close();

      // 5. "N dispensadas · ver": the list, "Trazer de volta".
      page = await open("&dismissed=1");
      const openList = page.locator("[data-brief-dismissed-open]");
      await expect(openList).toContainText("2 dispensadas · ver");
      await openList.scrollIntoViewIfNeeded();
      await shot(page, `triage-continuous-dismissed-foot-${tag}.png`);
      await openList.click();
      const list = page.locator("[data-brief-dismissed]");
      await expect(list.locator("[data-brief-dismissed-row]")).toHaveCount(2);
      await list.scrollIntoViewIfNeeded();
      await shot(page, `triage-continuous-dismissed-${tag}.png`);
      await list.locator('[data-brief-bring-back="r3/t12"]').click();
      await expect(list.locator("[data-brief-dismissed-row]")).toHaveCount(1);
      await page.close();

      // 6. "Concluir todas" (3) and "Dispensar 2 paradas": the summary built again brings back only the two that got
      // something new; settled again, each thread still counts once.
      page = await open("&arrive=batch");
      await page.getByRole("button", { name: "Concluir todas" }).click();
      await page.locator("[data-brief-sweep-open]").click();
      await page.locator("[data-brief-sweep-confirm]").click();
      await expect(page.locator("[data-brief-undo]")).toHaveCount(0);
      const batchCta = page.locator("[data-brief-cta]");
      await expect(batchCta).toContainText(/Feito hoje: 5\s*·\s*6 esperando/);
      await page.locator("[data-brief-triage]").first().click();
      const batchTop = page.locator("[data-triage-position]");
      await expect(batchTop).toHaveText(/Feito hoje: 5\s*·\s*8 esperando/);
      const batchItem = page.locator("[data-triage-item]").first();
      for (const [i, key] of ["r2/t7", "r2/t3"].entries()) {
        await page.keyboard.press("j");
        await expect(batchItem).toHaveAttribute("data-triage-item", key);
        await expect(
          batchItem.locator('[data-triage-back="answer"]'),
        ).toBeVisible();
        if (i === 0) await shot(page, `triage-continuous-batch-${tag}.png`);
      }
      await page.keyboard.press("e");
      await expect(batchTop).toHaveText(/Feito hoje: 5\s*·\s*7 esperando/);
      await page.close();

      // 7. The end: the real "Tudo em dia" with Dex, "Feito hoje" and "Ver as dispensadas".
      page = await open("&state=end&dismissed=1");
      const end = page.locator('[data-brief-end="card"]');
      await expect(end).toBeVisible();
      await expect(end.locator("[data-brief-done-today]")).toHaveText(
        "Feito hoje: 11",
      );
      await expect(end.locator('img[src="/inbox/dex-relax.webp"]')).toHaveCount(
        1,
      );
      await expect(end.locator("[data-brief-dismissed-link]")).toBeVisible();
      await shot(page, `triage-continuous-end-${tag}.png`);
      await end.locator("[data-brief-dismissed-link]").click();
      await expect(page.locator("[data-brief-dismissed]")).toBeVisible();
      await page.close();

      if (errors.length) throw new Error(`page errors: ${errors.join("; ")}`);
      await context.close();
    }
} finally {
  await browser.close();
  gallery.server.stop(true);
}
console.info("[triage-continuous] ok");

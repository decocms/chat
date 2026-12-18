// The orgs UX preview (`/?preview=orgs`, web/features/orgs/): walks its states at 1440 px and 390 px, light and dark,
// saves a screen of each and fails if a rule of the design is missing (the Externo badge, the org on a room, the
// rail's filter, the new room's org, the invite's warning). It needs no session and no Worker:
//   bun run dev:components   (Vite at http://127.0.0.1:5173), then
//   bun scripts/orgs-preview-browser.ts [--base <url>] [--out <dir>]
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, type Page } from "@playwright/test";

const arg = (name: string, fallback: string) => {
  const at = process.argv.indexOf(name);
  return at > 0 ? (process.argv[at + 1] ?? fallback) : fallback;
};
const base = arg("--base", "http://127.0.0.1:5173");
const out = arg("--out", "/tmp/deco-chat-orgs-preview");
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const errors: string[] = [];

async function open(
  width: number,
  theme: "light" | "dark",
  query: string,
): Promise<Page> {
  const page = await browser.newPage({
    viewport: { width, height: width > 900 ? 900 : 844 },
    deviceScaleFactor: 2,
    colorScheme: theme,
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(
    `${base}/?preview=orgs&theme=${theme}&${query.includes("lang=") ? "" : "lang=pt&"}${query}`,
  );
  await page.locator("[data-orgs-preview]").waitFor();
  await page.waitForTimeout(400);
  return page;
}
async function shot(page: Page, name: string) {
  await page.screenshot({ path: `${out}/${name}.png` });
  await page.close();
}

for (const theme of ["light", "dark"] as const) {
  // Desktop: the rail with every room, the org crumb, the externals, Equipe.
  let page = await open(1440, theme, "room=r-aurora-site");
  assert.equal(
    await page.locator("[data-orgs-rail] [data-room-id]").count(),
    7,
  );
  assert.ok(await page.locator("[data-room-org-crumb]").isVisible());
  assert.ok(await page.locator("[data-room-external-notice]").isVisible());
  assert.ok(
    await page
      .locator('[data-message-author="lia@estudio.test"] [data-external-badge]')
      .isVisible(),
  );
  assert.equal(
    await page
      .locator('[data-message-author="bruno@deco.test"] [data-external-badge]')
      .count(),
    0,
    "a deco person who is a member of the room's org is not external",
  );
  await page.locator('[data-room-id="r-brisa-campanha"] a').hover();
  await page.waitForTimeout(500);
  await shot(page, `desktop-room-${theme}`);

  page = await open(1440, theme, "room=r-aurora-site&open=filter");
  await page.locator("[data-org-filter-menu]").waitFor();
  await shot(page, `desktop-filter-${theme}`);

  page = await open(1440, theme, "room=r-aurora-site");
  await page.locator("[data-org-filter-button]").click();
  await page.locator('[data-org-filter="org-aurora"]').click();
  assert.equal(
    await page.locator("[data-orgs-rail] [data-room-id]").count(),
    2,
  );
  await shot(page, `desktop-filtered-${theme}`);

  page = await open(1440, theme, "room=r-brisa-campanha");
  assert.ok(await page.locator("[data-room-you-external]").isVisible());
  await shot(page, `desktop-guest-${theme}`);

  page = await open(1440, theme, "room=r-aurora-site&open=card");
  await page.locator("[data-person-card]").waitFor();
  await shot(page, `desktop-card-${theme}`);

  page = await open(1440, theme, "room=r-aurora-site&open=create");
  assert.ok(await page.locator("[data-new-room-org]").isVisible());
  assert.match(
    (await page.locator("[data-new-room-open]").textContent()) ?? "",
    /Aurora Moda/,
  );
  await shot(page, `desktop-create-${theme}`);

  page = await open(1440, theme, "room=r-aurora-site&open=invite");
  assert.equal(
    await page.locator("[data-orgs-invite] [data-external-badge]").count(),
    1,
  );
  assert.ok(await page.locator("[data-invite-external]").isVisible());
  await shot(page, `desktop-invite-${theme}`);

  page = await open(1440, theme, "open=orgs");
  assert.equal(await page.locator("[data-your-org]").count(), 3);
  await shot(page, `desktop-orgs-${theme}`);

  // One org: nothing about orgs shows, the Externo badge stays.
  page = await open(1440, theme, "scenario=one&room=r-deco-design");
  assert.equal(await page.locator("[data-org-filter-button]").count(), 0);
  assert.equal(await page.locator("[data-room-org-crumb]").count(), 0);
  assert.ok(
    await page
      .locator('[data-team-member="lia@estudio.test"] [data-external-badge]')
      .isVisible(),
  );
  await shot(page, `desktop-one-org-${theme}`);

  // Phone: Salas with the org pills, the room, Equipe.
  page = await open(390, theme, "view=list");
  assert.ok(
    await page.locator("[data-orgs-phone-list] [role=tablist]").isVisible(),
  );
  await shot(page, `phone-list-${theme}`);
  page = await open(390, theme, "view=room&room=r-aurora-site");
  await shot(page, `phone-room-${theme}`);
  page = await open(390, theme, "view=team&room=r-aurora-site");
  await shot(page, `phone-team-${theme}`);
  page = await open(390, theme, "view=room&room=r-aurora-site&open=invite");
  await shot(page, `phone-invite-${theme}`);
}

// English.
const page = await open(1440, "light", "room=r-aurora-site&lang=en");
assert.match(
  (await page.locator("[data-room-external-notice]").textContent()) ?? "",
  /outside Aurora Moda/,
);
await shot(page, "desktop-room-en");

await browser.close();
assert.deepEqual(errors, [], `page errors: ${errors.join("; ")}`);
console.log(`ok: screens in ${out}`);

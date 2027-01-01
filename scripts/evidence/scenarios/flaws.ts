// Throwaway: the pictures of two small fixes, before and after. Not for main.
import type { Scenario } from "../driver";
import { message, openPane, see } from "./tools";

const WIDTHS = [1024, 1100, 1180, 1280, 1366, 1440];
const scenarios: Scenario[] = [
  {
    name: "the selection bar beside the doc",
    covers: ["features/forward"],
    only: "desktop",
    async run(t) {
      const bar = "[data-forward-bar]";
      await t.open(`/b/${t.world.site}`);
      await openPane(t, "doc");
      await t.step("pick a message", async () => {
        const last = message(t, "Votei. Quem falta?");
        await last.hover();
        const direct = last.locator("[data-message-toolbar] [data-forward]");
        if (await direct.count()) await direct.first().click();
        else {
          await last.locator("[data-more-actions]").click();
          await see(t, "[data-message-menu] [data-forward]").click();
        }
        await see(t, bar).waitFor();
      });
      await t.step("many messages", () =>
        t.page
          .locator("[data-forward-pick=off]:visible")
          .first()
          .click({ modifiers: ["Shift"] }),
      );
      for (const width of WIDTHS)
        await t.step(`window of ${width} px`, async () => {
          await t.page.setViewportSize({ width, height: 800 });
          await t.page.mouse.move(0, 0);
          await see(t, bar).waitFor();
        });
      await t.page.setViewportSize({ width: 1280, height: 800 });
      await t.step("the copy fails", async () => {
        await t.page.evaluate(() => {
          navigator.clipboard.writeText = () => Promise.reject(new Error("no"));
          document.execCommand = () => false;
          document
            .querySelector<HTMLElement>(
              "[data-forward-bar] [data-forward-copy]",
            )
            ?.click();
        });
        await t.page.locator("[data-forward-copy-error]").waitFor({
          state: "attached",
        });
      });
    },
  },
  {
    name: "a link to a section of the settings",
    covers: ["features/account"],
    async run(t) {
      await t.open("/settings#device");
      await t.step("go up to your name", () =>
        see(t, "#account-name").scrollIntoViewIfNeeded(),
      );
      await t.step("save a new name", async () => {
        const saved = t.page.waitForResponse(
          (answer) =>
            answer.request().method() === "POST" &&
            new URL(answer.url()).pathname === "/api/me",
        );
        await see(t, "#account-name").fill("Ana de Lima");
        await t.page.keyboard.press("Enter");
        await saved;
      });
      await t.step("another section in the address", () =>
        t.page.evaluate(() => {
          location.hash = "#agents";
        }),
      );
    },
  },
];
export default scenarios;

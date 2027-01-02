// The task list of a doc, and the messages that go to another room ("Encaminhar").
import { arrives, hold, message, openPane, scenario, see } from "./tools";
import type { Driver } from "../driver";

const gone = (t: Driver, selector: string) =>
  t.page.locator(`${selector}:visible`).first().waitFor({ state: "hidden" });

export default [
  scenario({
    name: "edit the tasks",
    covers: ["features/tasks"],
    async run(t) {
      const list = "[data-document-tasks]",
        title = `${list} [data-task-title]`,
        edit = "[data-task-edit]",
        due = '[role="dialog"] form input';
      await t.open(`/b/${t.world.site}`);
      await t.step("the tasks", async () => {
        await openPane(t, "doc");
        await see(t, title).waitFor();
      });
      const begin = async () => {
        await t.press(see(t, title));
        await see(t, edit).waitFor();
      };
      const leave = (key: string) => async () => {
        await t.page.keyboard.press(key);
        await gone(t, edit);
      };
      await t.step("write over a title", begin);
      await t.step("Escape keeps the old one", async () => {
        await see(t, edit).fill("Nada disso");
        await leave("Escape")();
      });
      await t.step("an empty title changes nothing", async () => {
        await begin();
        await see(t, edit).fill("  ");
        await leave("Enter")();
      });
      await t.step("another title", async () => {
        await begin();
        await see(t, edit).fill("Revisar a home nova");
        await leave("Enter")();
        await see(t, title).filter({ hasText: "home nova" }).waitFor();
      });
      await t.step("the title is saved on the way out", async () => {
        await begin();
        await see(t, edit).fill("Revisar a home");
        await see(t, edit).blur();
        await gone(t, edit);
      });
      const day = async () => {
        if (!t.phone) await see(t, `${list} [data-task]`).hover();
        await t.press(see(t, "[data-due]"));
        await see(t, due).waitFor();
      };
      await t.step("the day", day);
      await t.step("Escape closes it", async () => {
        await t.page.keyboard.press("Escape");
        await gone(t, due);
      });
      await t.step("a day, and the button", async () => {
        await day();
        await see(t, due).fill("06/11");
        await t.press(see(t, '[role="dialog"] form button[type=submit]'));
        await gone(t, due);
      });
      await t.step("no to another day", async () => {
        await day();
        await see(t, due).fill("sex");
        await t.press(see(t, '[role="dialog"] form button[type=button]'));
        await gone(t, due);
      });
      await t.step("delete a task", async () => {
        const rows = t.page.locator(`${list} [data-task]:visible`),
          before = await rows.count();
        if (!t.phone) await rows.first().hover();
        await t.press(see(t, `${list} [data-tdel]`));
        await rows.nth(before - 1).waitFor({ state: "detached" });
      });
    },
  }),
  scenario({
    name: "forward messages",
    covers: ["features/forward"],
    async run(t) {
      const bar = "[data-forward-bar]",
        picker = "[data-forward-picker]",
        target = `${picker} [data-forward-target]`,
        last = () => message(t, "Votei. Quem falta?");
      const start = async () => {
        if (t.phone) {
          await hold(t, last());
          await t.press(see(t, "[data-sheet-forward]"));
        } else {
          await last().hover();
          const direct = last().locator(
            "[data-message-toolbar] [data-forward]",
          );
          if (await direct.count()) await direct.first().click();
          else {
            await last().locator("[data-more-actions]").click();
            await see(t, "[data-message-menu] [data-forward]").click();
          }
        }
        await see(t, bar).waitFor();
      };
      await t.open(`/b/${t.world.site}`);
      // Beside the doc at 1280 px the bar is wider than the chat, and its buttons are cut off.
      if (!t.phone)
        await t.step("close the panel", async () => {
          await see(t, "[data-side-panel-close]").click();
          await gone(t, "[data-side-panel-close]");
        });
      await t.step("pick a message", start);
      await t.step("pick another one", () =>
        t.press(t.page.locator("[data-forward-pick=off]:visible").last()),
      );
      if (!t.phone)
        await t.step("the ones between", () =>
          t.page
            .locator("[data-forward-pick=off]:visible")
            .first()
            .click({ modifiers: ["Shift"] }),
        );
      await t.step("the copy fails", async () => {
        await t.page.evaluate(() => {
          const page = window as unknown as { __copy: Clipboard["writeText"] };
          page.__copy = navigator.clipboard.writeText;
          navigator.clipboard.writeText = () => Promise.reject(new Error("no"));
          document.execCommand = () => false;
        });
        await t.press(see(t, "[data-forward-copy]"));
        await see(t, "[data-forward-copy-error]").waitFor();
      });
      await t.step("where to", async () => {
        await t.press(see(t, "[data-forward-open]"));
        await see(t, target).waitFor();
      });
      const query = see(t, '[role="dialog"] input');
      let release = () => {};
      const held = new Promise<void>((done) => (release = done));
      await t.page.route(/\/api\/search/, async (route) => {
        await held;
        await route.fallback();
      });
      await t.step("write: it looks in other rooms", async () => {
        await query.fill("pre");
        await see(t, `${picker} [role=status]`).waitFor();
      });
      await t.step("what it found", async () => {
        release();
        await gone(t, `${picker} [role=status]`);
      });
      await t.step("nothing has that name", async () => {
        await query.fill("zzzz");
        await t.page.waitForTimeout(600);
        await gone(t, `${picker} [role=status]`);
      });
      await t.step("Escape goes back to the bar", async () => {
        await t.page.keyboard.press("Escape");
        await gone(t, picker);
      });
      await t.step("send them to another room", async () => {
        await t.press(see(t, "[data-forward-open]"));
        await see(t, target).waitFor();
        await t.press(
          t.page
            .locator(
              `${target}:visible:not([data-forward-target^="${t.world.site}:"])`,
            )
            .first(),
        );
        await gone(t, picker);
        await see(t, "[data-composer] textarea").waitFor();
      });
      await t.step("back, and cancel", async () => {
        await t.page.goBack();
        await arrives(t, "Votei. Quem falta?");
        await start();
        await t.press(see(t, "[data-forward-cancel]"));
        await gone(t, bar);
      });
    },
  }),
];

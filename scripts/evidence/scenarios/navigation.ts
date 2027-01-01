import type { Locator } from "@playwright/test";
import type { Driver } from "../driver";
import { scenario, see } from "./tools";

// The navigation's menus, folders and "new" windows (web/features/app-navigation), which the other scenarios only see.

const escape = (t: Driver) => t.page.keyboard.press("Escape");
/** A room or a folder on a computer's rail. */
// The rail draws only the rooms with something new, an agent or a star: Site novo and Loja virtual here.
const tile = (t: Driver, id: string) =>
  see(t, `[data-rail-item="${id}"], [data-rail-member="${id}"]`);
const settle = (t: Driver, ms = 700) => t.page.waitForTimeout(ms);

/** The pointer leaves the rail, so no tooltip is over it. */
const away = (t: Driver) => t.page.mouse.move(700, 400);
/** The menu of a room in the folder, by keys. */
const memberMenu = async (t: Driver) => {
  await away(t);
  await settle(t, 300);
  const member = see(t, `[data-rail-member="${t.world.site}"] a`);
  if (!(await member.count())) {
    await see(t, "[data-rail-folder-tile]").focus();
    await t.page.keyboard.press("Enter");
  }
  await member.focus();
  await t.page.keyboard.press("Shift+F10");
  await see(t, "[data-room-menu]").waitFor();
};

/** A new folder gets its color with a second request, after the rail is saved: wait for it. */
const folderColor = (t: Driver) =>
  see(t, '[data-rail-folder-tile] svg[class*="text-room-tint-"]').waitFor();

/** Drags a tile as a person does: a press, small moves, a stop over the target, a release. */
async function carry(
  t: Driver,
  from: Locator,
  to: Locator,
  over = async () => {},
) {
  const [a, b] = [await from.boundingBox(), await to.boundingBox()];
  if (!a || !b) throw new Error("Nothing to drag");
  const middle = (box: NonNullable<typeof a>) => ({
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
  });
  const [start, end] = [middle(a), middle(b)];
  await t.page.mouse.move(start.x, start.y);
  await t.page.mouse.down();
  for (let step = 1; step <= 12; step++) {
    await t.page.mouse.move(
      start.x + ((end.x - start.x) * step) / 12,
      start.y + ((end.y - start.y) * step) / 12,
    );
    await settle(t, 40);
  }
  await settle(t, 400);
  await over();
  await t.page.mouse.up();
  await away(t);
}

const openPlus = async (t: Driver) => {
  await t.press(
    t.phone
      ? see(t, "[data-home-fab] button, button[data-home-fab]")
      : see(t, "[data-new-message]"),
  );
  await see(t, "[data-new-message-panel]").waitFor();
  await settle(t);
};
const people = (t: Driver) => see(t, "[data-new-message-panel] input");
const launcher = (t: Driver) => see(t, "[data-new-thread-launcher]");

export default [
  scenario({
    name: "nav: rail folders",
    only: "desktop",
    covers: ["features/app-navigation"],
    async run(t) {
      await t.open("/");
      await t.step("drop a room on a room", async () => {
        await carry(t, tile(t, t.world.shop), tile(t, t.world.site), () =>
          see(t, "[data-rail-drop-hint]").waitFor(),
        );
        await see(t, "[data-folder-name-field] input").waitFor();
        await folderColor(t);
        await settle(t);
      });
      await t.step("name the folder", async () => {
        await t.page.keyboard.type("Casa");
        await t.page.keyboard.press("Enter");
        await see(t, "[data-folder-name-field] input").waitFor({
          state: "hidden",
        });
        await settle(t);
      });
      const folder = () => see(t, "[data-rail-folder-tile]");
      await t.step("open or close the folder", () => folder().click());
      await t.step("close or open it again", () => folder().click());
      await t.step("the folder's menu", () =>
        folder().click({ button: "right" }),
      );
      await t.step("its colors", async () => {
        await see(t, "[data-folder-menu-color]").click();
        await see(t, "[data-folder-tint]").waitFor();
      });
      await t.step("pick a color", async () => {
        await t.page.locator("[data-folder-tint]:visible").nth(1).click();
        await settle(t);
      });
      await t.step("rename it with F2", async () => {
        await folder().focus();
        await t.page.keyboard.press("F2");
        await see(t, "[data-folder-name-field] input").fill("Trabalho");
        await t.page.keyboard.press("Enter");
        await settle(t);
      });
      await t.step("a room's menu: move", async () => {
        await memberMenu(t);
        await see(t, "[data-room-menu-folders]").click();
        await see(t, "[data-room-menu-take-out]").waitFor();
      });
      await t.step("out of the folder", async () => {
        await see(t, "[data-room-menu-take-out]").click();
        await settle(t);
      });
      await t.step("a room's menu: order", async () => {
        await away(t);
        await tile(t, t.world.site).locator("a").first().focus();
        await t.page.keyboard.press("Shift+F10");
        await see(t, "[data-room-menu-reorder]").click();
        await settle(t);
      });
      await t.step("Escape closes the menus", async () => {
        await escape(t);
        await escape(t);
      });
      // A folder with one room left dissolves: make it again to undo it.
      await t.step("make the folder again", async () => {
        await carry(t, tile(t, t.world.shop), tile(t, t.world.site), () =>
          see(t, "[data-rail-drop-hint]").waitFor(),
        );
        await see(t, "[data-folder-name-field] input").waitFor();
        await folderColor(t);
        await t.page.keyboard.press("Enter");
        await settle(t);
      });
      await t.step("undo the folder", async () => {
        await folder().click({ button: "right" });
        await see(t, "[data-folder-menu-delete]").click();
        await settle(t);
      });
    },
  }),
  scenario({
    name: "nav: rail foot",
    only: "desktop",
    covers: ["features/app-navigation"],
    async run(t) {
      await t.open("/");
      await t.step("show the names", async () => {
        await see(t, "[data-rail-names]").click();
        await settle(t);
      });
      await t.step("hide the names by keys", async () => {
        await t.page.keyboard.press("ControlOrMeta+Shift+KeyD");
        await settle(t);
      });
      await t.step("the other rooms", async () => {
        await see(t, "[data-rail-quiet-loose] [data-rail-quiet]").click();
        await see(t, "[data-search]").waitFor();
        await settle(t);
      });
      await t.step("Escape closes the search", () => escape(t));
      await t.step("the guide", () => see(t, '[data-tour="guide"]').click());
      await t.step("feedback", async () => {
        await see(t, "[data-guide-feedback]").click();
        await t.page.getByRole("dialog").first().waitFor();
      });
      await t.step("Escape closes it", () => escape(t));
    },
  }),
  scenario({
    name: "nav: room menu and its dialogs",
    only: "desktop",
    covers: ["features/app-navigation"],
    async run(t) {
      await t.open("/");
      const menu = () => tile(t, t.world.shop).click({ button: "right" });
      await t.step("a favorite", async () => {
        await menu();
        await see(t, "[data-room-menu-favorite]").click();
        await settle(t);
      });
      await t.step("read or unread", async () => {
        await menu();
        await see(t, "[data-room-menu-read]").click();
        await settle(t);
      });
      await t.step("archive, asked", async () => {
        await menu();
        await see(
          t,
          "[data-room-menu-archive], [data-room-menu-leave]",
        ).click();
        await t.page.getByRole("dialog").first().waitFor();
      });
      await t.step("Escape keeps the room", () => escape(t));
      await t.step("edit the room", async () => {
        await tile(t, t.world.site).click({ button: "right" });
        await see(t, "[data-room-menu-edit]").click();
        await t.page.getByRole("dialog").first().waitFor();
      });
      await t.step("its icon", () => see(t, "[data-room-icon-open]").click());
      await t.step("Escape goes back", () => escape(t));
      await t.step("Escape closes it", () => escape(t));
      await t.open("/", "home again");
      await t.step("the menu by keys", async () => {
        await tile(t, t.world.shop).locator("a").first().focus();
        await t.page.keyboard.press("Shift+F10");
        await see(t, "[data-room-menu]").waitFor();
      });
      await t.step("Escape closes the menu", () => escape(t));
      const edit = async () => {
        await tile(t, t.world.site).click({ button: "right" });
        await see(t, "[data-room-menu-edit]").click();
        await see(t, "#room-name").waitFor();
        await settle(t);
      };
      await t.step("edit it: another color", async () => {
        await edit();
        await see(t, '[data-room-tints] [data-tint="pink"]').click();
        await settle(t);
      });
      await t.step("another name, saved with Enter", async () => {
        await see(t, "#room-name").fill("Site novo, outro nome");
        await t.page.keyboard.press("Enter");
        await settle(t, 1500);
      });
      await t.step("close it, if it is open", () => escape(t));
      await t.step("yes, archive it", async () => {
        await menu();
        await see(t, "[data-room-menu-archive]").click();
        await t.page
          .getByRole("dialog")
          .locator("[data-room-archive] button")
          .last()
          .click();
        await settle(t, 1500);
      });
    },
  }),
  scenario({
    name: "nav: new room",
    covers: ["features/app-navigation", "features/rooms"],
    async run(t) {
      await t.open("/");
      const words = () => see(t, "#new-room");
      const open = async () => {
        if (t.phone) {
          await openPlus(t);
          await t.press(see(t, "[data-new-room]"));
        } else
          await t.page
            .getByRole("button", { name: /^(Nova sala|New room)$/ })
            .first()
            .click();
        await words().waitFor();
        await settle(t);
      };
      await t.step("open it", open);
      await t.step("its words", () => words().fill("Sala do teste"));
      await t.step("its icon", () => t.press(see(t, "[data-new-room-icon]")));
      await t.step("Escape goes back to the room", () => escape(t));
      await t.step("only for people you invite", () =>
        t.press(see(t, "[data-new-room-private] [role=switch]")),
      );
      await t.step("cancel", () =>
        t.press(
          t.page
            .getByRole("dialog")
            .getByRole("button", { name: /^(Cancelar|Cancel)$/ })
            .first(),
        ),
      );
      await t.step("it is there again", open);
      await t.step("Enter makes it", async () => {
        await words().fill("Sala do teste");
        await words().press("Enter");
        await t.page.waitForURL(/\/b\//);
        await settle(t, 3500);
      });
    },
  }),
  scenario({
    name: "nav: company rooms",
    covers: ["features/app-navigation"],
    async run(t) {
      const bruno = t.as("bruno");
      for (const title of ["Anúncios", "Café"]) {
        const { id } = await bruno.http<{ id: string }>("/api/books", {
          title,
        });
        await bruno.http(`/api/books/${id}/org`, { open: true });
      }
      await t.open("/");
      await t.step("the list", async () => {
        await t.press(see(t, "[data-company-rooms-button]"));
        await see(t, "[data-company-rooms]").waitFor();
        await settle(t);
      });
      await t.step("Escape closes it", () => escape(t));
      await t.step("join one", async () => {
        await t.press(see(t, "[data-company-rooms-button]"));
        await t.press(
          see(t, "[data-company-rooms]")
            .getByRole("button", { name: /^(Entrar|Join)/ })
            .first(),
        );
        await t.page.waitForURL(/\/b\//);
        await settle(t, 3500);
      });
    },
  }),
  scenario({
    name: "nav: new message",
    covers: ["features/app-navigation"],
    async run(t) {
      await t.open("/");
      await t.step("the +", () => openPlus(t));
      await t.step("find a person", async () => {
        await people(t).fill("bruno");
        await see(t, "[data-contact]").waitFor();
      });
      await t.step("find nobody", () => people(t).fill("zzzz"));
      await t.step("one person of a group", async () => {
        await people(t).fill("");
        await t.press(see(t, "[data-add-to-group]"));
      });
      await t.step("two people", () => t.press(see(t, "[data-add-to-group]")));
      await t.step("Backspace takes one out", async () => {
        await people(t).focus();
        await t.page.keyboard.press("Backspace");
      });
      await t.step("the × takes the other out", () =>
        t.press(see(t, "[data-picked] button")),
      );
      await t.step("an email from outside", () =>
        people(t).fill("novo@fora.test"),
      );
      await t.step("Enter asks for the first message", async () => {
        await people(t).press("Enter");
        await see(t, "[data-new-message-panel] textarea").waitFor();
      });
      await t.step("cancel it", () =>
        t.press(see(t, "[data-new-message-panel] form button[type=button]")),
      );
      await t.step("send the request", async () => {
        await people(t).fill("novo@fora.test");
        await t.press(see(t, "[data-contact-stranger]"));
        await see(t, "[data-new-message-panel] textarea").fill("Olá!");
        await t.press(
          see(t, "[data-new-message-panel] form button[type=submit]"),
        );
        await see(t, "[data-sent-request]").waitFor();
        await settle(t);
      });
      await t.step("take the request back", async () => {
        await t.press(see(t, "[data-sent-request] button"));
        await t.page
          .locator("[data-sent-request]:visible")
          .waitFor({ state: "hidden" });
      });
      await t.step("Escape closes it", () => escape(t));
      await t.step("it starts again empty", () => openPlus(t));
      await t.step("open a person's DM", async () => {
        await people(t).fill("bruno");
        await t.press(see(t, "[data-contact]"));
        await t.page.waitForURL(new RegExp(t.world.dm));
        await settle(t);
      });
    },
  }),
  scenario({
    name: "nav: nova thread",
    covers: ["features/app-navigation"],
    async run(t) {
      await t.open("/");
      const text = () =>
        see(t, "[data-new-thread-launcher] [data-composer] textarea");
      await t.step("open it", async () => {
        await openPlus(t);
        await t.press(see(t, "[data-new-thread-row]"));
        await text().waitFor();
        await settle(t);
      });
      await t.step("the rooms", async () => {
        await t.press(see(t, "[data-new-thread-room]"));
        await see(t, "[data-new-thread-rooms]").waitFor();
      });
      await t.step("no room has this name", () =>
        see(t, "[data-new-thread-rooms] input").fill("zzzz"),
      );
      await t.step("pick a room", async () => {
        await see(t, "[data-new-thread-rooms] input").fill("loja");
        await t.press(
          see(t, `[data-new-thread-room-option="${t.world.shop}"]`),
        );
        await text().waitFor();
        await settle(t, 2200);
      });
      if (!t.phone) {
        await t.step("the next room by keys, with the text", async () => {
          await text().fill("Uma ideia");
          await t.page.keyboard.press("ControlOrMeta+ArrowDown");
          await settle(t, 2200);
        });
        await t.step("the first room by keys", async () => {
          await t.page.keyboard.press("ControlOrMeta+Digit1");
          await settle(t, 2200);
        });
      }
      await t.step("Escape keeps the text", async () => {
        await text().fill("Uma ideia");
        await escape(t);
        await launcher(t).waitFor({ state: "hidden" });
      });
      await t.step("it is there again", async () => {
        await openPlus(t);
        await t.press(see(t, "[data-new-thread-row]"));
        await text().waitFor();
        await settle(t);
      });
      await t.step("send opens the thread", async () => {
        await t.press(
          see(t, "[data-new-thread-launcher] [data-composer-send]"),
        );
        await launcher(t).waitFor({ state: "hidden" });
        await t.page
          .locator("[data-chat-message]")
          .filter({ hasText: "Uma ideia" })
          .last()
          .waitFor();
        // The room reads its scheduled messages and the list gets the thread: wait for both.
        await settle(t, 3500);
      });
    },
  }),
  scenario({
    name: "nav: dm list and requests",
    covers: ["features/app-navigation"],
    async run(t) {
      await t.open(`/b/${t.world.dm}`);
      if (t.phone) {
        await t.open("/", "home");
        await t.step("the DMs", () =>
          t.press(see(t, '[data-phone-tab="dms"]')),
        );
      } else {
        const row = see(t, `[data-dm="${t.world.group}"] a`);
        if (await row.count()) {
          await t.step("the group's menu", () =>
            row.click({ button: "right" }),
          );
          await t.step("Escape closes it", () => escape(t));
          await t.step("open the group", () => row.click());
        }
      }
      await t.open("/", "the Inbox");
      const request = see(t, "[data-request]");
      await t.step("decline the invite", async () => {
        if (!t.phone) await request.hover();
        await t.press(
          request.getByRole("button", { name: /^(Recusar|Decline)$/ }),
        );
        await request.waitFor({ state: "hidden" });
        await settle(t);
      });
    },
  }),
];

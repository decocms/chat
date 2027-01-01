// What repeats in a room: a message that is edited or folded, a thread's card under it, the agents of a person, and the
// search of the list beside a conversation.
import type { Driver } from "../driver";
import { arrives, hold, message, openPane, scenario, see } from "./tools";

const gone = (t: Driver, selector: string) =>
  t.page.locator(`${selector}:visible`).first().waitFor({ state: "hidden" });
const EDITOR = "[data-message-editor]";
const LONG = Array.from(
  { length: 30 },
  (_, line) => `Linha ${line + 1} do texto longo.`,
).join("\n\n");

/** Opens the editor of one's own message: the toolbar or its menu on a computer, the sheet on a phone. */
async function edit(t: Driver, text: string) {
  const mine = message(t, text);
  if (t.phone) {
    await hold(t, mine.locator("[data-message-body]").first());
    await t.press(see(t, "[data-message-sheet] [data-sheet-edit]"));
  } else {
    await mine.hover();
    const direct = mine.locator("[data-message-toolbar] [data-edit-message]");
    if (await direct.count()) await direct.first().click();
    else {
      await mine.locator("[data-more-actions]").click();
      await see(t, "[data-message-menu] [data-edit-message]").click();
    }
  }
  await see(t, `${EDITOR} textarea`).waitFor();
}

export default [
  scenario({
    name: "edit in place: names, emoji and the save",
    covers: ["features/chat", "features/composer"],
    async run(t) {
      const { site, threads } = t.world,
        thread = threads.search;
      await t.as("ana").say(site, "Escrevo o texto hoje.", { thread });
      const box = () => see(t, `${EDITOR} textarea`),
        list = "[data-message-editor-mentions]";
      await t.open(`/b/${site}?t=${thread}`);
      await t.step("edit it", () => edit(t, "Escrevo o texto hoje."));
      await t.step("the list of names", async () => {
        await t.page.keyboard.type(" @");
        await see(t, list).waitFor();
      });
      await t.step("the next name", () => t.page.keyboard.press("ArrowDown"));
      await t.step("only Bruno", () => t.page.keyboard.type("bru"));
      await t.step("take the name", async () => {
        await t.page.keyboard.press("Enter");
        await gone(t, list);
      });
      await t.step("Escape closes only the list", async () => {
        await t.page.keyboard.type("@cla");
        await see(t, list).waitFor();
        await t.page.keyboard.press("Escape");
        await gone(t, list);
        await box().waitFor();
      });
      await t.step("the emoji", () =>
        t.press(see(t, "[data-message-editor-emoji]")),
      );
      await t.step("Escape closes the emoji", () =>
        t.page.keyboard.press("Escape"),
      );
      await t.step("cancel", async () => {
        await t.press(see(t, "[data-message-editor-cancel]"));
        await gone(t, EDITOR);
      });
      if (!t.phone) {
        await t.step("edit it with the keys", () =>
          edit(t, "Escrevo o texto hoje."),
        );
        await t.step("Escape leaves it", async () => {
          await t.page.keyboard.press("Escape");
          await gone(t, EDITOR);
        });
      }
      await t.step("edit it again", () => edit(t, "Escrevo o texto hoje."));
      // The room does not take it: the text stays in the box, with the reason.
      const refuse = (route: import("@playwright/test").Route) =>
        /msg\.edit/.test(route.request().postData() ?? "")
          ? route.fulfill({ status: 500, body: "{}" })
          : route.fallback();
      await t.step("the save fails", async () => {
        await t.page.route("**/api/rpc", refuse);
        await box().fill("Escrevo o texto amanhã.");
        await t.press(see(t, "[data-message-editor-save]"));
        await see(t, `${EDITOR} [role=alert]`).waitFor();
      });
      await t.step("save it", async () => {
        await t.page.unroute("**/api/rpc", refuse);
        await t.press(see(t, "[data-message-editor-save]"));
        await gone(t, EDITOR);
        await arrives(t, "Escrevo o texto amanhã.");
      });
    },
  }),
  scenario({
    name: "fold of a long message",
    covers: ["features/chat", "features/chat-viewport"],
    async run(t) {
      const { site, threads } = t.world,
        thread = threads.search;
      await t.as("bruno").say(site, `O texto longo.\n\n${LONG}`, { thread });
      const fold = () => see(t, "[data-message-fold-toggle]"),
        state = (open: boolean) =>
          see(t, `[data-message-fold-toggle][aria-expanded=${open}]`).waitFor();
      await t.open(`/b/${site}?t=${thread}`);
      await t.step("open it", async () => {
        await fold().scrollIntoViewIfNeeded();
        await t.press(fold());
        await state(true);
      });
      await t.step("fold it", async () => {
        await fold().scrollIntoViewIfNeeded();
        await t.press(fold());
        await state(false);
      });
      await t.step("a press on its text opens it", async () => {
        await t.press(
          message(t, "O texto longo.").getByText("Linha 1 do texto longo."),
        );
        await state(true);
      });
      if (t.phone) return;
      const turned = () => t.page.waitForTimeout(600);
      await t.step("fold it with the keys", async () => {
        await fold().focus();
        await t.page.keyboard.press("Enter");
        await state(false);
        await turned();
      });
      await t.step("open it with the keys", async () => {
        await t.page.keyboard.press("Enter");
        await state(true);
        await turned();
      });
    },
  }),
  scenario({
    name: "thread card: its files and its menu",
    covers: ["features/room-sidebar", "features/chat"],
    async run(t) {
      const { site } = t.world,
        bruno = t.as("bruno"),
        thread = "a1b2c3d4";
      // At the foot of the room: a phone draws only the last messages.
      const from = await bruno.say(site, "Vamos trocar a fonte do site?");
      await bruno.commands(site, [
        { t: "epic", title: "Fonte do site", from, id: thread },
      ]);
      const files: string[] = [];
      for (const name of ["a", "b", "c", "a"])
        files.push(
          (
            await bruno.upload(
              site,
              `colunas-${name}.txt`,
              "text/plain",
              `Colunas ${name} ${files.length}`,
            )
          ).id,
        );
      // Ana follows the thread: its card counts what is new to her.
      await t.as("ana").say(site, "Pode ser a Inter.", { thread });
      for (const file of files)
        await bruno.say(site, "Mais um arquivo.", {
          thread,
          files: [file],
        });
      const card = () => see(t, `[data-thread-card="${thread}"]`),
        menu = `[data-thread-menu="${thread}"]`;
      const openMenu = async () => {
        if (t.phone) await hold(t, card());
        else await card().click({ button: "right" });
        await see(t, menu).waitFor();
      };
      await t.open(`/b/${site}`);
      await t.step("the card", () => card().scrollIntoViewIfNeeded());
      await t.step("a file of the thread", async () => {
        await t.press(see(t, 'a[title="colunas-b.txt"]'));
        await see(t, "[data-file-viewer]").waitFor();
      });
      await t.step("close the file", async () => {
        await t.page.goBack();
        await gone(t, "[data-file-viewer]");
      });
      await t.step("its menu", openMenu);
      await t.step("rename it", async () => {
        await t.press(see(t, `${menu} [data-thread-menu-rename]`));
        await see(t, "[data-thread-rename-input]").waitFor();
      });
      await t.step("the new name", async () => {
        await see(t, "[data-thread-rename-input]").fill("Fonte nova");
        await t.page.keyboard.press("Enter");
        await gone(t, "[data-thread-rename-input]");
      });
      await t.step("open the thread", async () => {
        await t.press(card());
        await arrives(t, "Mais um arquivo.");
      });
    },
  }),
  scenario({
    name: "list search beside a conversation",
    only: "desktop",
    covers: ["features/room-sidebar", "features/smart-inbox"],
    async run(t) {
      const { dm } = t.world,
        bruno = t.as("bruno");
      // More than one page of the server (30).
      for (let n = 1; n <= 33; n++) await bruno.say(dm, `Orçamento ${n}`);
      const box = () => see(t, "[data-list-top-bar] input"),
        results = "[data-smart-search-results]",
        rest = () => t.page.waitForTimeout(900);
      await t.open(`/b/${dm}`);
      await t.step("a word", async () => {
        await box().fill("orçamento");
        await see(t, "[data-inbox-hit-message]").waitFor();
        await rest();
      });
      await t.step("more results", async () => {
        const more = see(t, `${results}`).getByRole("button", {
          name: /^(Mostrar mais|Show more)$/,
        });
        await more.scrollIntoViewIfNeeded();
        await more.click();
        await rest();
      });
      await t.step("nothing found", async () => {
        await box().fill("zzzzzz");
        await see(t, "[data-inbox-search-empty]").waitFor();
      });
      let refuse = true;
      await t.page.route("**/search?**", (route) =>
        refuse
          ? route.fulfill({ status: 500, json: { error: "no" } })
          : route.fallback(),
      );
      await t.step("the server does not answer", async () => {
        await box().fill("orçamento 2");
        await see(t, "[data-inbox-search-error]").waitFor();
      });
      refuse = false;
      await t.step("try again", async () => {
        await see(t, "[data-inbox-search-error] button").click();
        await gone(t, "[data-inbox-search-error]");
        await rest();
      });
      await t.step("go to the message", async () => {
        await see(t, `${results} [data-inbox-hit-message]`).click();
        await rest();
      });
    },
  }),
  scenario({
    name: "agents of each person",
    covers: ["features/room-sidebar", "features/room-shell"],
    async run(t) {
      const { site } = t.world;
      for (const who of ["ana", "bruno"] as const) {
        const agent = await t.as(who).agent();
        await agent("read_room", { room_id: site }).catch(() => {});
        await agent.switchOn(site);
        await agent("read_room", { room_id: site });
      }
      await t.open(`/b/${site}`);
      await t.step("the people", async () => {
        await openPane(t, "people");
        await see(t, "[data-pane-people]").waitFor();
      });
      const chip = (who: string) =>
        see(t, `[data-pane-people] [data-team-chip="${who}@example.test"]`);
      await t.step("Bruno's agents", () =>
        t.phone ? chip("bruno").tap() : chip("bruno").hover(),
      );
      if (t.phone) return;
      await t.step("the pointer leaves", () => t.page.mouse.move(2, 2));
      await t.step("with the keys", () => chip("bruno").focus());
      await t.step("my own agents", async () => {
        await chip("ana").click();
        await t.page.waitForTimeout(600);
      });
    },
  }),
];

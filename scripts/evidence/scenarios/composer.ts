import type { Driver } from "../driver";
import { picture } from "../seed";
import { arrives, field, message, openPane, scenario, see } from "./tools";

const plus = (t: Driver) => t.press(see(t, "[data-composer-more]"));
const menuItem = (t: Driver, pt: string, en: string) =>
  t.page
    .locator('[role="menuitem"]:visible')
    .filter({ hasText: new RegExp(`${pt}|${en}`) })
    .first();
const options = (t: Driver) =>
  t.page.locator("[data-composer-suggestions]:visible [role=option]");

export default [
  scenario({
    name: "composer draft",
    common: true,
    covers: ["features/composer"],
    async run(t) {
      const { site, threads } = t.world;
      await t.open(`/b/${site}`);
      await t.step("put the focus in the box", () => t.press(field(t)));
      await t.step("type two lines", async () => {
        await t.page.keyboard.type("Primeira linha com *negrito*");
        await t.page.keyboard.press("Shift+Enter");
        await t.page.keyboard.type("segunda linha");
      });
      await t.open(`/b/${site}?t=${threads.footer}`, "go to a thread");
      await t.open(`/b/${site}`, "come back: the draft is there");
      await t.step("send", async () => {
        await t.press(see(t, "[data-composer-send]"));
        await arrives(t, "segunda linha");
      });
    },
  }),
  scenario({
    name: "composer suggestions",
    covers: ["features/composer"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      const type = (text: string) => t.page.keyboard.type(text);
      await t.step("@ opens the people", async () => {
        await t.press(field(t));
        await type("Oi @");
        await options(t).first().waitFor();
      });
      await t.step("a letter makes the list shorter", () => type("b"));
      await t.step("delete it: the list is whole", () =>
        t.page.keyboard.press("Backspace"),
      );
      await t.step("arrow down twice", async () => {
        await t.page.keyboard.press("ArrowDown");
        await t.page.keyboard.press("ArrowDown");
      });
      await t.step("arrow up", () => t.page.keyboard.press("ArrowUp"));
      await t.step("Enter picks", () => t.page.keyboard.press("Enter"));
      await t.step("@ again, with a name", async () => {
        await type("e @cla");
        await options(t).first().waitFor();
      });
      await t.step("pick with the pointer", () => t.press(options(t).first()));
      await t.step("# opens the rooms", async () => {
        await type("em #");
        await options(t).first().waitFor();
      });
      await t.step("# with a name", () => type("Loj"));
      await t.step("pick the room", () => t.press(options(t).first()));
      await t.step(": opens the emoji", async () => {
        await type(" :hea");
        await options(t).first().waitFor();
      });
      await t.step("another emoji word", async () => {
        for (let i = 0; i < 3; i++) await t.page.keyboard.press("Backspace");
        await type("roc");
        await options(t).first().waitFor();
      });
      await t.step("pick the emoji", () => t.press(options(t).first()));
      await t.step("Escape closes the list", async () => {
        await type(" @");
        await options(t).first().waitFor();
        await t.page.keyboard.press("Escape");
      });
      await t.step("send", async () => {
        await t.press(see(t, "[data-composer-send]"));
        await arrives(t, "Oi");
      });
    },
  }),
  scenario({
    name: "mention a person outside",
    covers: ["features/composer", "features/people"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      await t.step("@ and the name", () =>
        field(t).pressSequentially("Oi @dav", { delay: 30 }),
      );
      await t.step("pick", () => t.page.keyboard.press("Enter"));
      await t.step("send", () => t.press(see(t, "[data-composer-send]")));
    },
  }),
  scenario({
    name: "composer attachments",
    covers: ["features/composer", "features/chat", "features/file-viewer"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      const attach = async (
        ...files: { name: string; mimeType: string; buffer: Buffer }[]
      ) => {
        const item = menuItem(t, "Anexar arquivo", "Attach");
        if (!(await item.count())) await plus(t);
        const [chooser] = await Promise.all([
          t.page.waitForEvent("filechooser"),
          // With the keyboard on a computer: the pointer would then be over a message, whose bar comes or not.
          t.phone ? item.tap() : item.press("Enter"),
        ]);
        await chooser.setFiles(files);
      };
      const image = (name: string, color: [number, number, number]) => ({
        name,
        mimeType: "image/png",
        buffer: Buffer.from(picture(200, 140, color)),
      });
      const cards = t.page.locator("[data-composer-attachment]:visible");
      const ready = (count: number) =>
        t.page.waitForFunction(
          (wanted) =>
            document.querySelectorAll("[data-composer-attachment]").length ===
              wanted &&
            ![...document.querySelectorAll("[data-composer-attachment]")].some(
              (card) => /Enviando|Sending|Uploading/.test(card.textContent!),
            ),
          count,
        );
      await t.step("the + menu", () => plus(t));
      // A phone has no Escape key: there a second tap on + closes the menu.
      await t.step("close the menu", () =>
        t.phone ? plus(t) : t.page.keyboard.press("Escape"),
      );
      await t.step("add a picture and a text", async () => {
        await attach(image("azul.png", [60, 90, 200]), {
          name: "lista.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("um\ndois\n"),
        });
        await ready(2);
      });
      const remove = (index: number) =>
        t.press(cards.nth(index).locator("button").last());
      await t.step("remove the picture", async () => {
        await remove(0);
        await ready(1);
      });
      await t.step("put another picture in its place", async () => {
        await attach(image("verde.png", [50, 150, 80]));
        await ready(2);
      });
      await t.step("send", async () => {
        await field(t).fill("Com dois anexos.");
        await t.press(see(t, "[data-composer-send]"));
        await arrives(t, "Com dois anexos.");
      });
      await t.step("open the picture", () =>
        t.press(
          message(t, "Com dois anexos.")
            .locator("[data-message-image]")
            .first(),
        ),
      );
      await t.step("Escape closes it", () => t.page.keyboard.press("Escape"));
    },
  }),
  scenario({
    name: "poll",
    covers: ["features/composer", "features/chat-interactive"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      const poll = t.page.locator("[data-poll]:visible").last();
      await t.step("vote", async () => {
        await t.press(poll.locator('[data-vote="1"]'));
        await poll.locator('[data-vote="1"][aria-pressed="true"]').waitFor();
      });
      await t.step("a colleague votes", async () => {
        const id = await poll.getAttribute("data-poll");
        await t.as("clara").commands(t.world.site, [{ t: "vote", id, opt: 0 }]);
        await poll.locator('[data-vote-voters="0"]').waitFor();
      });
      await t.step("change the vote", async () => {
        // At the left: the faces of the voters are over the middle of a narrow row.
        const option = poll.locator('[data-vote="0"]'),
          position = { x: 12, y: 12 };
        await (t.phone ? option.tap({ position }) : option.click({ position }));
        await poll.locator('[data-vote="0"][aria-pressed="true"]').waitFor();
      });
      await t.step("open the new poll", async () => {
        await plus(t);
        await t.press(menuItem(t, "Criar votação", "poll"));
        await see(t, "[data-poll-option]").waitFor();
      });
      const inputs = t.page.locator("[data-poll-option] input:visible");
      await t.step("fill it in, with one more option", async () => {
        await see(t, '[role="dialog"] form input').fill("Qual dia?");
        await inputs.nth(0).fill("Segunda");
        await inputs.nth(1).fill("Terça");
        await t.press(see(t, "[data-poll-add]"));
        await t.page.keyboard.type("Quarta");
      });
      await t.step("remove an option", () =>
        t.press(see(t, '[data-poll-remove="1"]')),
      );
      await t.step("make the poll", async () => {
        await t.press(see(t, '[role="dialog"] button[type="submit"]'));
        await t.page.getByText("Qual dia?").first().waitFor();
      });
    },
  }),
  scenario({
    name: "emoji picker",
    covers: ["features/composer"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      await t.step("open", async () => {
        if (await t.page.locator("[data-composer-emoji]:visible").count())
          await t.press(see(t, "[data-composer-emoji]"));
        else {
          await plus(t);
          await t.press(menuItem(t, "Emoji", "Emoji"));
        }
        await see(t, "[data-emoji-loaded]").waitFor();
      });
      await t.step("search", async () => {
        await see(t, "[data-emoji-picker] input").fill("gato");
      });
      await t.step("no result", async () => {
        await see(t, "[data-emoji-picker] input").fill("zzzz");
      });
      await t.step("pick", async () => {
        await see(t, "[data-emoji-picker] input").fill("festa");
        await t.press(see(t, "[data-emoji-picker] [data-emoji]"));
      });
    },
  }),
  scenario({
    name: "voice message",
    covers: ["features/composer", "features/voice"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      // The wave and the time follow the fake microphone: their pictures are not compared.
      const mask = [t.page.locator("[data-voice-bar]")];
      await t.step(
        "record one second, then pause",
        async () => {
          await t.press(see(t, "[data-voice-record]"));
          await see(t, "[data-voice-bar]").waitFor();
          await t.page.getByText("0:01").first().waitFor();
          await t.press(see(t, "[data-voice-pause]"));
        },
        { mask },
      );
      await t.step("throw it away", () =>
        t.press(see(t, "[data-voice-bar] button")),
      );
    },
  }),
  scenario({
    name: "scheduled message",
    covers: ["features/schedule", "features/composer"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      const times = async () => {
        await plus(t);
        await t.press(see(t, "[data-composer-schedule]"));
      };
      await t.step("write, then the times", async () => {
        await field(t).fill("Bom dia! Saiu a página.");
        await times();
        await see(t, "[data-schedule-at]").waitFor();
      });
      await t.step("another date and time", async () => {
        await t.press(see(t, "[data-schedule-custom]"));
        await see(t, "[data-schedule-picker]").waitFor();
      });
      const days = t.page.locator("[data-schedule-day]:visible:enabled");
      await t.step("pick a day", () => t.press(days.nth(4)));
      await t.step("the arrow keys go to other days", async () => {
        await t.page.keyboard.press("ArrowRight");
        await t.page.keyboard.press("ArrowDown");
      });
      await t.step("change the time", async () => {
        await see(t, "[data-schedule-picker] input").fill("16:45");
      });
      await t.step("schedule it", () =>
        t.press(see(t, "[data-schedule-confirm]")),
      );
      await t.step("the scheduled messages", () =>
        t.press(see(t, "[data-slot-action]")),
      );
    },
  }),
  scenario({
    name: "agent question",
    covers: [
      "features/composer",
      "features/chat-interactive",
      "features/snackbar",
    ],
    async run(t) {
      const { site, threads } = t.world;
      const agent = await t.as("ana").agent();
      await agent("read_room", { room_id: site });
      await agent("post", {
        room_id: site,
        thread: threads.search,
        text: "❓ Seu Claude pergunta · **Texto**\nQual texto fica na busca vazia?",
        choices: ["Nada encontrado", "Tente outra palavra", "Nenhum texto"],
        model: "Claude",
      });
      await t.open(`/b/${site}?t=${threads.search}`, "a question that waits");
      await t.step("open the question", async () => {
        const option = t.page.locator("[data-ask-option]:visible");
        if (!(await option.count()))
          await t.press(
            see(t, ":is([data-slot-action], [data-slot-row] button)"),
          );
        await option.first().waitFor();
      });
      await t.step("arrow down", () => t.page.keyboard.press("ArrowDown"));
      // The room does not answer: the notice says it, and the answer is not lost.
      const refuse = async (route: import("@playwright/test").Route) =>
        /"msg"|"answer"/.test(route.request().postData() ?? "")
          ? route.fulfill({ status: 500, body: "{}" })
          : route.fallback();
      await t.step("the answer fails", async () => {
        await t.page.route("**/api/rpc", refuse);
        await t.press(t.page.locator("[data-ask-option]:visible").nth(1));
        const confirm = t.page.locator("[data-ask-confirm]:visible");
        if (await confirm.count()) await t.press(confirm.first());
        await t.page.waitForTimeout(1500);
      });
      await t.step("the answer goes through", async () => {
        await t.page.unroute("**/api/rpc", refuse);
        const retry = t.page.locator(
          ":is([data-answer-retry], [data-outgoing-retry], [data-slot-action]):visible",
        );
        if (await retry.count()) await t.press(retry.first());
        await t.page.waitForTimeout(1500);
      });
      await t.open(`/b/${site}?t=${threads.search}`, "open it again");
    },
  }),
  scenario({
    name: "offline",
    covers: ["features/composer", "features/state", "features/room-cache"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      const context = t.page.context();
      await t.step("write with no connection", async () => {
        await context.setOffline(true);
        await field(t).fill("Escrita sem conexão.");
        await t.press(see(t, "[data-composer-send]"));
        await t.page.waitForTimeout(2500);
      });
      await t.step("the connection comes back", async () => {
        await context.setOffline(false);
        await t.page
          .getByText(/^(Sem conexão|No connection)$/)
          .first()
          .waitFor({ state: "hidden", timeout: 25_000 });
        // "Conectado" stays for a moment.
        await t.page.waitForTimeout(600);
        await t.page
          .getByText(/^(Conectado|Connected)$/)
          .first()
          .waitFor({ state: "hidden" });
      });
      await t.step("send it again", async () => {
        const retry = t.page.locator("[data-outgoing-retry]:visible");
        if (await retry.count()) await t.press(retry.first());
        await t.page.waitForFunction(
          () =>
            !document.querySelector("[data-outgoing]") &&
            /Escrita sem conexão/.test(document.body.innerText),
        );
      });
    },
  }),
  scenario({
    name: "doc not saved",
    covers: ["features/documents", "features/state"],
    async run(t) {
      // The editor's own connection (/yjs) goes dead: what the person types stays in the page.
      let dead = false;
      await t.page.routeWebSocket(/\/yjs\//, (socket) => {
        const server = socket.connectToServer();
        socket.onMessage((data) => dead || server.send(data));
        server.onMessage((data) => dead || socket.send(data));
      });
      const press = (name: RegExp) =>
        t.press(t.page.getByRole("button", { name }).first());
      const edit = () => t.press(see(t, "[data-document-edit]"));
      const connected = () =>
        t.page
          .getByText(/^(Conexão ao vivo sincronizada|Live connection sync)/)
          .first()
          .waitFor();
      const write = async (text: string) => {
        await see(t, "[data-document-editor] .cm-content").focus();
        await t.page.keyboard.press("Control+End");
        await t.page.keyboard.insertText(text);
      };
      await t.open(`/b/${t.world.shop}`);
      await t.step("edit the doc", async () => {
        await openPane(t, "doc");
        await edit();
        await connected();
        await write("Primeira linha salva.");
        // The room gets the text from the editor's server a moment later.
        await t.page.waitForTimeout(3000);
      });
      const lose = async (text: string) => {
        dead = true;
        await write(text);
        await edit();
        await t.page
          .getByText(/^(Há uma edição não salva|There.s an unsaved edit)/)
          .first()
          .waitFor();
      };
      await t.step("write on a dead connection, and close the editor", () =>
        lose("\n\nLinha sem conexão."),
      );
      await t.step("look at the kept text", () => t.press(see(t, "summary")));
      await t.step("copy it", () => press(/^(Copiar texto|Copy retained)/));
      await t.step("edit again, with a connection", async () => {
        dead = false;
        await edit();
        await connected();
      });
      await t.step("use the kept text", async () => {
        await press(/^(Usar texto|Use retained)/);
        await t.page.waitForTimeout(3000);
      });
      await t.step("close the editor", edit);
      await t.step("lose another edit", async () => {
        await edit();
        await connected();
        await lose("\n\nOutra linha perdida.");
      });
      await t.step("throw it away", () =>
        press(/^(Descartar texto|Discard retained)/),
      );
    },
  }),
  scenario({
    name: "tasks and doc",
    covers: ["features/documents", "features/tasks", "features/rich-text"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      await t.step("open the doc", async () => {
        await openPane(t, "doc");
        await see(t, "[data-document-preview]").waitFor();
      });
      await t.step("check a task", () =>
        t.press(
          see(
            t,
            "[data-document-tasks] :is([role=checkbox], input[type=checkbox])",
          ),
        ),
      );
      await t.step("who does the task", async () => {
        await t.press(see(t, "[data-owner]"));
        await see(t, '[role="option"]').waitFor();
      });
      await t.step("give it to Bruno", () =>
        t.press(
          t.page
            .locator('[role="option"]:visible')
            .filter({ hasText: "Bruno" })
            .first(),
        ),
      );
      await t.step("its day", async () => {
        if (!t.phone) await see(t, "[data-owner]").hover();
        await t.press(see(t, "[data-due]"));
        await see(t, '[role="dialog"] form input').fill("sex");
      });
      await t.step("save the day", async () => {
        await t.page.keyboard.press("Enter");
        await t.page
          .locator('[role="dialog"]:visible form input')
          .waitFor({ state: "hidden" });
      });
      await t.step("edit the doc", async () => {
        await t.press(see(t, "[data-document-edit]"));
        await see(t, "[data-document-editor]").waitFor();
      });
    },
  }),
];

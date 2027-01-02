import type { Driver } from "../driver";
import {
  arrives,
  field,
  hold,
  message,
  openPane,
  scenario,
  see,
} from "./tools";

/** The room's list opens on what waits for you; the pill shows the rest. */
const allThreads = (t: Driver) => t.press(see(t, '[data-list-pill="all"]'));
const confirmDelete = (t: Driver) =>
  t.press(
    t.page
      .locator('[role="alertdialog"], [role="dialog"]')
      .getByRole("button", { name: /^(Apagar|Delete)$/ }),
  );

export default [
  scenario({
    name: "room",
    common: true,
    covers: [
      "features/chat",
      "features/room-shell",
      "features/room-layout",
      "features/room-scope",
      "features/chat-viewport",
      "features/room-sidebar",
    ],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      const list = see(t, "[data-chat-timeline]");
      await t.step(
        "scroll up",
        async () => {
          await list.hover();
          await t.page.mouse.wheel(0, -2500);
        },
        { dayPill: true },
      );
      await t.step("the newest message", () =>
        t.press(see(t, "[data-chat-latest]")),
      );
      await t.step("a message comes in", async () => {
        await t.as("bruno").say(t.world.site, "Mensagem nova do Bruno.");
        await arrives(t, "Mensagem nova do Bruno.");
      });
      await t.step("a reaction comes in", async () => {
        await t
          .as("bruno")
          .commands(t.world.site, [
            { t: "react", id: t.world.messages.plan, emoji: "🎉" },
          ]);
        await t.page.getByText("🎉").first().waitFor();
      });
      await t.open(`/b/${t.world.shop}`, "a room with news");
      await t.open(`/b/${t.world.empty}`, "an empty room");
      await t.step("back", () => t.page.goBack());
    },
  }),
  scenario({
    name: "conversations",
    covers: ["features/chat", "features/room-shell", "features/people"],
    async run(t) {
      await t.open(`/b/${t.world.dm}`, "a DM");
      await t.step("answer the DM", async () => {
        await field(t).fill("Já olhei, está ótimo.");
        await t.press(see(t, "[data-composer-send]"));
        await arrives(t, "Já olhei");
      });
      await t.open(`/b/${t.world.group}`, "a group");
      await t.open(`/b/${t.world.privateRoom}`, "a private room");
      await t.open(`/b/${t.world.invited}`, "a room with an invite");
    },
  }),
  scenario({
    name: "message actions",
    only: "desktop",
    covers: ["features/chat", "features/composer", "features/forward"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      const last = message(t, "Votei. Quem falta?");
      await t.step("point at a message", () => last.hover());
      await t.step("quick reaction", () =>
        last.locator("[data-quick-react]").first().click(),
      );
      await t.step("all reactions", async () => {
        await last.hover();
        await last.locator("[data-more-reactions]").first().click();
      });
      await t.step("Escape closes the reactions", () =>
        t.page.keyboard.press("Escape"),
      );
      await t.step("more actions", async () => {
        await last.hover();
        await last.locator("[data-more-actions]").click();
      });
      await t.step("Escape closes the menu", () =>
        t.page.keyboard.press("Escape"),
      );
      await t.step("copy the text", async () => {
        await last.hover();
        const direct = last.locator("[data-message-toolbar] [data-copy]");
        if (await direct.count()) return direct.first().click();
        await last.locator("[data-more-actions]").click();
        await see(t, "[data-message-menu] [data-copy]").click();
      });
      await t.step("reply", async () => {
        await last.hover();
        await last.locator("[data-reply]").first().click();
      });
      await t.step("send the reply", async () => {
        await t.page.keyboard.type("Falta o Davi.");
        await t.page.keyboard.press("Enter");
        await arrives(t, "Falta o Davi.");
      });
      const mine = message(t, "Falta o Davi.");
      const act = async (hook: string) => {
        await mine.hover();
        const direct = mine.locator(`[data-message-toolbar] [${hook}]`);
        if (await direct.count()) return direct.first().click();
        await mine.locator("[data-more-actions]").click();
        await see(t, `[data-message-menu] [${hook}]`).click();
      };
      await t.step("edit my message", () => act("data-edit-message"));
      await t.step("save the edit", async () => {
        await see(t, "[data-message-editor] textarea").fill("Falta a Clara.");
        await t.page.keyboard.press("Enter");
        await arrives(t, "Falta a Clara.");
      });
      const edited = message(t, "Falta a Clara.");
      await t.step("forward", async () => {
        await edited.hover();
        const direct = edited.locator("[data-message-toolbar] [data-forward]");
        if (await direct.count()) return direct.first().click();
        await edited.locator("[data-more-actions]").click();
        await see(t, "[data-message-menu] [data-forward]").click();
      });
      await t.step("Escape closes forward", () =>
        t.page.keyboard.press("Escape"),
      );
      await t.step("delete my message", async () => {
        await edited.hover();
        await edited.locator("[data-more-actions]").click();
        await see(t, "[data-message-menu] [data-delete-message]").click();
      });
      await t.step("yes, delete it", () => confirmDelete(t));
      await t.step("make a thread", async () => {
        await last.hover();
        const direct = last.locator(
          "[data-message-toolbar] [data-start-thread]",
        );
        if (await direct.count()) await direct.first().click();
        else {
          await last.locator("[data-more-actions]").click();
          await see(t, "[data-message-menu] [data-start-thread]").click();
        }
        await t.page.waitForURL(/[?&]t=/);
      });
    },
  }),
  scenario({
    name: "message sheet",
    only: "phone",
    covers: ["features/chat", "features/composer"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      const body = () =>
        message(t, "Votei. Quem falta?").locator("[data-message-body]").first();
      await t.step("hold a message", async () => {
        await hold(t, body());
        await see(t, "[data-message-sheet]").waitFor();
      });
      await t.step("copy the text", async () => {
        await t.press(see(t, "[data-sheet-copy]"));
      });
      await t.step("hold it again", async () => {
        await hold(t, body());
        await see(t, "[data-message-sheet]").waitFor();
      });
      await t.step("react", () =>
        t.press(see(t, "[data-message-sheet] [data-quick-react]")),
      );
      await t.step("reply from the sheet", async () => {
        await hold(t, body());
        await t.press(see(t, "[data-sheet-reply]"));
      });
      await t.step("send the reply", async () => {
        await field(t).fill("Falta o Davi.");
        await t.press(see(t, "[data-composer-send]"));
        await arrives(t, "Falta o Davi.");
      });
      await t.step("delete my message", async () => {
        await hold(
          t,
          message(t, "Falta o Davi.").locator("[data-message-body]").first(),
        );
        await t.press(see(t, "[data-sheet-delete]"));
      });
      await t.step("yes, delete it", () => confirmDelete(t));
    },
  }),
  scenario({
    name: "thread",
    common: true,
    covers: [
      "features/chat",
      "features/room-sidebar",
      "features/room-shell",
      "features/chat-interactive",
      "features/tasks",
    ],
    async run(t) {
      const { site, threads } = t.world;
      await t.open(`/b/${site}?t=${threads.prices}`, "open the thread");
      if (t.phone)
        await t.step("the room's threads", () =>
          t.press(see(t, '[data-phone-thread-item="threads"]')),
        );
      await t.step("all the threads", () => allThreads(t));
      await t.step("another thread", async () => {
        await t.press(
          t.page
            .locator("[data-inbox-row]:visible")
            .filter({ hasText: /Rodapé/ })
            .first(),
        );
        await arrives(t, "Três colunas prontas");
      });
      await t.step("write in the thread", async () => {
        await field(t).fill("Olhei: pode publicar.");
        await t.press(see(t, "[data-composer-send]"));
        await arrives(t, "Olhei: pode publicar.");
      });
      await t.step("back", () => t.page.goBack());
      await t.open(`/b/${site}?t=${threads.old}`, "a thread that is done");
    },
  }),
  scenario({
    name: "thread menu",
    covers: ["features/room-sidebar"],
    async run(t) {
      await t.open(`/b/${t.world.site}?t=${t.world.threads.prices}`);
      if (t.phone)
        await t.step("the room's threads", () =>
          t.press(see(t, '[data-phone-thread-item="threads"]')),
        );
      await t.step("all the threads", () => allThreads(t));
      const row = t.page
        .locator("[data-inbox-row]:visible")
        .filter({ hasText: /Rodapé/ })
        .first();
      const menu = () =>
        t.phone ? hold(t, row) : row.click({ button: "right" });
      await t.step("open the menu", async () => {
        await menu();
        await see(t, "[data-thread-menu-rename]").waitFor();
      });
      await t.step("rename", () =>
        t.press(see(t, "[data-thread-menu-rename]")),
      );
      await t.step("save the name", async () => {
        await see(t, "[data-thread-rename-input]").fill("Rodapé do site");
        await t.page.keyboard.press("Enter");
        await t.page
          .locator("[data-inbox-row]:visible")
          .filter({ hasText: "Rodapé do site" })
          .first()
          .waitFor();
      });
      // It leaves the list of what is open.
      const done = t.page
        .locator("[data-inbox-row]:visible")
        .filter({ hasText: /Busca vazia/ })
        .first();
      await t.step("the menu of another thread", () =>
        t.phone ? hold(t, done) : done.click({ button: "right" }),
      );
      await t.step("its status", async () => {
        await t.press(see(t, "[data-thread-menu-status]"));
        // The list beside gets the thread's tasks again, a moment later. Its snackbar stays 7 seconds, so it is gone in
        // some runs and not in others: "rows that leave" compares it.
        const said = t.page
          .getByText(/Thread (marcada como feita|marked as done)/)
          .filter({ visible: true })
          .first();
        await said.waitFor();
        await said.waitFor({ state: "hidden" });
      });
    },
  }),
  scenario({
    name: "charts with their data",
    covers: ["features/chat-interactive"],
    async run(t) {
      const agent = await t.as("ana").agent();
      await agent("read_room", { room_id: t.world.site });
      const data = ["Set", "Out", "Nov", "Dez"].map((mes, i) => ({
        mes,
        loja: 10 + i * 10,
        site: 45 - i * 8,
      }));
      const chart = (type: string, title: string) => ({
        type,
        props: {
          title,
          x: "mes",
          data,
          series: [
            { field: "loja", label: "Loja" },
            { field: "site", label: "Site", color: 4 },
          ],
        },
      });
      await agent("post", {
        room_id: t.world.site,
        thread: t.world.threads.footer,
        text: "Gráficos do mês.",
        card: {
          root: "c",
          elements: {
            c: {
              type: "Card",
              props: { title: "Vendas" },
              children: ["lines", "areas", "columns", "spark"],
            },
            lines: chart("LineChart", "Linhas"),
            areas: chart("AreaChart", "Áreas"),
            columns: chart("BarChart", "Colunas"),
            spark: { type: "Sparkline", props: { data: [3, 8, 5, 9] } },
          },
        },
      });
      await t.open(`/b/${t.world.site}?t=${t.world.threads.footer}`);
    },
  }),
  scenario({
    name: "cards",
    covers: ["features/chat-interactive", "features/rich-text"],
    async run(t) {
      const agent = await t.as("ana").agent();
      await agent("read_room", { room_id: t.world.site });
      const labels = ["Set", "Out", "Nov", "Dez"];
      const card = (props: object, children: string[], more: object) => ({
        root: "c",
        state: {
          rows: labels.map((mes, i) => ({
            mes,
            loja: 10 + i * 10,
            site: 45 - i * 8,
          })),
        },
        elements: { c: { type: "Card", props, children }, ...more },
      });
      const series = (type: string, title: string, more: object = {}) => ({
        type,
        props: {
          ...more,
          title,
          x: "mes",
          data: { $state: "/rows" },
          series: [
            { field: "loja", label: "Loja" },
            { field: "site", label: "Site" },
          ],
        },
      });
      await agent("post", {
        room_id: t.world.site,
        thread: t.world.threads.footer,
        text: "Números do mês.",
        card: card(
          { title: "Vendas", subtitle: "Quatro meses" },
          ["bar", "line", "many", "lines", "columns"],
          {
            bar: {
              type: "Chart",
              props: {
                title: "Barras",
                kind: "bar",
                data: labels.map((label, i) => ({ label, value: 40 + i * 25 })),
              },
            },
            line: {
              type: "Chart",
              props: {
                title: "Linha",
                kind: "line",
                data: labels.map((label, i) => ({ label, value: 90 - i * 15 })),
              },
            },
            many: {
              type: "Chart",
              props: {
                title: "Duas séries",
                kind: "bar",
                labels,
                series: [
                  { name: "Loja", values: [10, 20, 30, 40] },
                  { name: "Site", values: [15, 15, 35, 25] },
                ],
              },
            },
            lines: series("LineChart", "Linhas"),
            columns: series("BarChart", "Colunas"),
          },
        ),
      });
      await agent("post", {
        room_id: t.world.site,
        thread: t.world.threads.footer,
        text: "Escolha o que fazer.",
        card: card({ title: "Estado" }, ["s", "t", "h", "p", "l", "d", "a"], {
          s: { type: "Section", props: { title: "Resumo" }, children: ["x"] },
          h: series("BarChart", "Deitado", { horizontal: true }),
          x: {
            type: "Text",
            props: { content: "Tudo pronto para publicar.", style: "bold" },
          },
          t: {
            type: "Table",
            props: {
              headers: ["Página", "Página", "Estado"],
              rows: [
                ["Preços", "Preços", "pronta"],
                ["Rodapé", "Preços", "pronta"],
              ],
            },
          },
          p: {
            type: "Select",
            props: {
              label: "Página",
              bind: "/page",
              options: [
                { label: "Preços", value: "prices" },
                { label: "Rodapé", value: "footer" },
              ],
            },
          },
          l: {
            type: "List",
            props: { items: [{ nome: "Ana" }, { nome: "Bruno" }], as: "who" },
            children: ["n"],
          },
          n: { type: "Text", props: { content: { $item: "nome" } } },
          d: { type: "Divider", props: {} },
          a: { type: "Actions", children: ["b1", "b2"] },
          b1: {
            type: "Button",
            props: { label: "Publicar", style: "primary" },
          },
          b2: { type: "Button", props: { label: "Esperar" } },
        }),
      });
      await t.open(
        `/b/${t.world.site}?t=${t.world.threads.footer}`,
        "a thread with cards",
      );
      await t.step("open the long card", async () => {
        const fold = t.page
          .locator('[data-message-fold-toggle][aria-expanded="false"]:visible')
          .first();
        if (await fold.count()) await t.press(fold);
      });
      await t.step("the charts with series", () =>
        message(t, "Números do mês.")
          .locator("[data-card-series-chart]")
          .last()
          .scrollIntoViewIfNeeded(),
      );
      await t.step("a value in the chart", async () => {
        const chart = message(t, "Números do mês.")
          .locator("[data-card-series-chart]")
          .first();
        const box = await chart.boundingBox();
        if (!box) throw new Error("No chart");
        const x = box.x + box.width / 2,
          y = box.y + box.height / 2;
        if (t.phone) await t.page.touchscreen.tap(x, y);
        else await t.page.mouse.move(x, y, { steps: 3 });
      });
      await t.step("open the other card", async () => {
        const fold = message(t, "Escolha o que fazer.").locator(
          '[data-message-fold-toggle][aria-expanded="false"]',
        );
        if (await fold.count()) await t.press(fold.first());
      });
      await t.step("its list of pages", () =>
        t.press(
          message(t, "Escolha o que fazer.").locator("[id$=-select]").first(),
        ),
      );
      await t.step("pick another page", () =>
        t.press(t.page.getByRole("option", { name: "Rodapé" }).first()),
      );
      await t.step("the card's button", () =>
        t.press(
          message(t, "Escolha o que fazer.")
            .locator("[data-card-answer]")
            .first(),
        ),
      );
      await t.open(
        `/b/${t.world.site}?t=${t.world.threads.prices}`,
        "a card with fields and a table",
      );
    },
  }),
  scenario({
    name: "agent work",
    covers: [
      "features/chat-interactive",
      "features/chat",
      "features/tasks",
      "features/room-sidebar",
      "features/file-viewer",
    ],
    async run(t) {
      const { site, threads } = t.world;
      const agent = await t.as("ana").agent(),
        other = await t.as("bruno").agent();
      // Else the server approves each permission by itself.
      await t.as("ana").http("/api/me/auto-approve", { on: false });
      await agent("read_room", { room_id: site });
      const made = (await agent("add_task", {
        room_id: site,
        epic_id: threads.footer,
        title: "Medir a altura",
      })) as { task_id?: string };
      await agent("set_task_status", {
        room_id: site,
        task_id: made.task_id,
        status: "doing",
      });
      await agent("post", {
        room_id: site,
        thread: threads.footer,
        text: "⏸ Seu Claude pede permissão · **WebFetch**\nAbrir example.test",
        choices: ["Aprovar", "Negar"],
        permission: { tool: "WebFetch", hosts: ["example.test"] },
        model: "Claude",
      });
      await agent("post", {
        room_id: site,
        thread: threads.prices,
        text: "Quais planos ficam na página?",
        choices: ["Mensal", "Anual", "Por uso"],
        multi: true,
        model: "Claude",
      });
      await agent("suggest_thread", {
        room_id: site,
        title: "Fotos novas",
        why: "A Clara falou das fotos duas vezes.",
        tasks: ["Escolher as fotos", "Cortar as fotos"],
      });
      await other.switchOn(site);
      await other("read_room", { room_id: site });
      await other("post", {
        room_id: site,
        thread: threads.footer,
        text: "Bruno, qual cor fica no rodapé?",
        choices: ["Cinza", "Branco"],
        model: "Claude",
      });
      const bruno = t.as("bruno");
      for (const text of ["versão 1", "versão 2, maior"]) {
        const file = await bruno.upload(
          site,
          "rodape.txt",
          "text/plain",
          `Rodapé, ${text}.`,
        );
        await bruno.say(site, `Arquivo: ${text}`, {
          thread: threads.footer,
          files: [file.id],
        });
      }
      await t.open(`/b/${site}?t=${threads.footer}`, "what the agents ask");
      await t.step("open the permission", async () => {
        await t.press(
          see(t, ":is([data-slot-action], [data-slot-row] button)"),
        );
        await see(t, "[data-ask-always]").waitFor();
      });
      await t.step("always approve this site", async () => {
        await t.press(see(t, "[data-ask-always]"));
        const confirm = t.page.locator("[data-ask-confirm]:visible");
        if (await confirm.count()) await t.press(confirm.first());
        // The answer comes to the list of a computer a moment later.
        if (!t.phone)
          await t.page
            .locator("[data-inbox-row]:visible")
            .filter({ hasText: "Aprovar" })
            .first()
            .waitFor();
      });
      await t.step("the doc of the thread", () => openPane(t, "doc"));
      await t.open(`/b/${site}?t=${threads.prices}`, "a question with many");
      await t.open(`/b/${site}?t=pre:0`, "a thread that @chat suggests");
      await t.step("accept it", async () => {
        await t.press(see(t, "[data-suggestion-preview] button"));
        // Else the message that comes under the pointer has its toolbar, sooner or later.
        if (!t.phone) await t.page.mouse.move(2, 2);
      });
    },
  }),
  scenario({
    name: "rows that leave",
    // The rows close with an animation, in code that reduced motion skips.
    motion: true,
    covers: ["features/room-sidebar", "features/application"],
    async run(t) {
      const row = (text: RegExp) =>
        t.page
          .locator(":is([data-inbox-row], [data-thread-inbox-row]):visible")
          .filter({ hasText: text })
          .first();
      const finish = async (text: RegExp) => {
        await t.step("the menu of a thread", () =>
          t.phone ? hold(t, row(text)) : row(text).click({ button: "right" }),
        );
        await t.step("done: its row leaves", async () => {
          // The Inbox of a phone has no "done" there.
          await t.press(
            see(
              t,
              (await t.page
                .locator("[data-thread-menu-status]:visible")
                .count())
                ? "[data-thread-menu-status]"
                : "[data-thread-menu-dismiss]",
            ),
          );
          await row(text).waitFor({ state: "hidden" });
        });
      };
      await t.open("/");
      await finish(/Busca vazia/);
      await t.open(`/b/${t.world.site}?threads=1`, "the room's threads");
      await finish(/Página de preços/);
    },
  }),
];

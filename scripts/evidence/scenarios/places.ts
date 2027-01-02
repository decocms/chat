import type { Driver } from "../driver";
import { PEOPLE } from "../people";
import { NOW } from "../seed";
import { ORIGIN } from "../server";
import {
  arrives,
  field,
  message,
  openPane,
  pressPane,
  scenario,
  see,
} from "./tools";

type Row = Record<string, unknown>;
/** Changes the room's agents answer, as only a runner on a real computer can. Your agents get `more`. `context` is how
 *  full each agent is. `twin` is the name of a second agent of yours, and `removing` are on their way out. */
const reportAgents = (
  t: Driver,
  {
    more,
    context,
    twin,
    removing,
  }: { more: Row; context?: Row; twin?: string; removing?: Row[] },
) =>
  t.page.route(/\/api\/books\/[^/]+\/agents(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await t.forward(route);
    const answer = (await response.json()) as Record<string, unknown>;
    const mine = (answer.mine ?? []) as Row[],
      ids = new Set(mine.map(({ id }) => id));
    const second = (rows: unknown, extra: Row = {}) => {
      const list = ((rows ?? []) as Row[]).map((row) => ({ ...row, ...extra }));
      if (!twin) return list;
      return list.flatMap((row) =>
        ids.has(row.id) || ids.has(row.agent_id)
          ? [
              row,
              {
                ...row,
                name: twin,
                ...("id" in row ? { id: `${String(row.id)}2` } : {}),
                ...("agent_id" in row
                  ? { agent_id: `${String(row.agent_id)}2` }
                  : {}),
              },
            ]
          : [row],
      );
    };
    await route.fulfill({
      status: response.status,
      json: {
        ...answer,
        mine: second(mine, more),
        callable: second(answer.callable, context ? { context } : {}),
        roster: second(answer.roster),
        ...(removing ? { removing } : {}),
      },
    });
  });

const BAR = {
  variables: { PHONE_BOTTOM_BAR: "on" },
  covers: [
    "features/phone-bar",
    "features/room-shell",
    "features/room-layout",
    "features/composer",
  ],
};
function barOf(t: Driver) {
  /** What just came up takes no press for a moment, so that a second tap does not hit it. */
  const tap = async (selector: string) => {
    await see(t, selector).waitFor();
    await t.page.waitForTimeout(700);
    await see(t, selector).tap();
  };
  return {
    tap,
    openMap: () => tap("[data-phone-bar-place]"),
    place: (id: string) => tap(`[data-phone-map-place="${id}"]`),
    /** The field of a conversation is always there. A build before that had a pencil for it, and a history entry. */
    write: async () => {
      if (await t.page.locator("[data-phone-bar-write]:visible").count())
        await tap("[data-phone-bar-write]");
      else await tap("[data-composer] textarea");
    },
    leave: async () => {
      if (await t.page.locator("[data-phone-room-top]:visible").count())
        await field(t).blur();
      else await t.page.goBack();
    },
    /** At the top of a conversation; in the map before that. */
    search: async () => {
      if (await t.page.locator("[data-phone-top-search]:visible").count())
        return tap("[data-phone-top-search]");
      await tap("[data-phone-bar-place]");
      await tap("[data-phone-map-search]");
    },
  };
}

const pills = async (t: Driver) => {
  const all = t.page.locator("[data-list-pill]:visible");
  const names = await all.evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("data-list-pill")!),
  );
  for (const name of [...new Set(names)])
    await t.step(`the list "${name}"`, () =>
      t.press(see(t, `[data-list-pill="${name}"]`)),
    );
};

export default [
  scenario({
    name: "inbox",
    common: true,
    covers: [
      "features/application",
      "features/home",
      "features/smart-inbox",
      "features/list-pills",
      "features/waits",
      "features/state",
      "features/navigation",
    ],
    async run(t) {
      await t.open("/");
      await pills(t);
      await t.step("open a thread", async () => {
        const all = see(t, "[data-list-pill]");
        if (await all.count()) await t.press(all);
        await t.press(
          t.page
            .locator(
              ":is([data-thread-inbox-row], [data-inbox-row], [data-inbox-open]):visible",
            )
            .filter({ hasText: /Página de preços/ })
            .first(),
        );
        await arrives(t, "O preço anual está certo?");
      });
      await t.step("back", () => t.page.goBack());
      await t.step("forward", () => t.page.goForward());
    },
  }),
  scenario({
    name: "phone tabs",
    common: true,
    only: "phone",
    covers: [
      "features/home",
      "features/app-navigation",
      "features/user-center",
      "features/account",
    ],
    async run(t) {
      await t.open("/");
      const tabs = await t.page
        .locator("[data-phone-tab]:visible")
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("data-phone-tab")!),
        );
      for (const tab of tabs)
        await t.step(`the tab "${tab}"`, () =>
          t.press(see(t, `[data-phone-tab="${tab}"]`)),
        );
      await t.step("close it", () => t.page.keyboard.press("Escape"));
      await t.open("/", "home again");
      await t.step("the + button", () =>
        t.press(see(t, "[data-home-fab] button, button[data-home-fab]")),
      );
      await t.step("Escape closes it", () => t.page.keyboard.press("Escape"));
      await t.step("search", () =>
        t.press(see(t, "[data-home-search] input, input[data-home-search]")),
      );
      await t.step("search a room", async () => {
        await t.page.keyboard.type("Loja");
        await t.page.waitForTimeout(600);
      });
    },
  }),
  scenario({
    name: "phone room bar",
    common: true,
    only: "phone",
    covers: ["features/room-shell", "features/room-layout", "features/chat"],
    async run(t) {
      await t.open(`/b/${t.world.site}?t=${t.world.threads.prices}`);
      const items = await t.page
        .locator("[data-phone-thread-item]:visible")
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("data-phone-thread-item")!),
        );
      for (const item of items.filter((name) => name !== "inbox"))
        await t.step(`the bar's "${item}"`, () =>
          t.press(see(t, `[data-phone-thread-item="${item}"]`)),
        );
      await t.open(`/b/${t.world.site}`, "the room");
      await t.step("the ⋮ menu", () =>
        t.press(see(t, "[data-room-bar] [data-phone-more]")),
      );
      await t.step("close the menu", () => t.page.keyboard.press("Escape"));
      await t.step("back to the list", () =>
        t.press(see(t, "[data-phone-back]")),
      );
    },
  }),
  // The one bar at the bottom, for the people who have the flag (src/flags.ts `phoneBarOn`).
  scenario({
    name: "phone bottom bar",
    only: "phone",
    ...BAR,
    async run(t) {
      const { site, threads } = t.world,
        { tap, openMap, write, leave } = barOf(t);
      await t.open(`/b/${site}?threads=1`, "the threads");
      await t.step("open a thread", () =>
        see(t, `[data-inbox-row="${threads.prices}"]`).tap(),
      );
      await t.step("the map", openMap);
      await t.step("the actions", () => tap("[data-phone-map-more]"));
      await t.step("Back goes to the map", () => t.page.goBack());
      await t.step("Back closes the map", () => t.page.goBack());
      await t.step("write", write);
      await t.step("a draft", () => field(t).fill("Falta uma foto."));
      await t.step("leave the draft", leave);
      await t.step("go on with the draft", write);
      await t.step("send", () => tap("[data-composer-send]"));
      if (await t.page.locator("[data-composer-close]:visible").count())
        await t.step("close the composer", () => tap("[data-composer-close]"));
    },
  }),
  scenario({
    name: "phone bottom bar: places",
    only: "phone",
    ...BAR,
    async run(t) {
      const { tap, openMap, place, search } = barOf(t);
      await t.open(`/b/${t.world.site}?t=${t.world.threads.prices}`);
      await t.step("the map", openMap);
      await t.step("to the doc", () => place("doc"));
      await t.step("the bar's Back", () => tap("[data-phone-bar-back]"));
      await t.step("search", search);
      await t.step("a word", () =>
        see(t, "[data-room-search-field] input").fill("rodapé"),
      );
      await t.step("Back leaves the search", () =>
        tap(":is([data-phone-back], [data-phone-bar-back])"),
      );
      await t.step("the map, to the room's chat", openMap);
      await t.step("the chat", () => place("chat"));
    },
  }),
  scenario({
    name: "phone bottom bar: over a pane",
    only: "phone",
    ...BAR,
    async run(t) {
      const { tap, openMap, place } = barOf(t),
        thread = `/b/${t.world.site}?t=${t.world.threads.prices}`,
        write = () => tap("[data-phone-bar-write]"),
        escape = () => t.page.keyboard.press("Escape");
      const doc = async (name: string) => {
        await t.open(thread, name);
        await t.step(`${name}: the map`, openMap);
        await t.step(`${name}: the doc`, () => place("doc"));
      };
      await doc("write");
      await t.step("write over the doc", write);
      await t.step("a draft", () => field(t).fill("Falta uma foto."));
      await t.step("Escape closes the composer", escape);
      await t.step("Enter on the pencil", async () => {
        // The bar that came back takes no press for a moment.
        await t.page.waitForTimeout(700);
        await see(t, "[data-phone-bar-write]").press("Enter");
      });
      // Only a screen reader and a keyboard have this button.
      await t.step("the button closes it", () =>
        see(t, "[data-composer-close]").press("Enter"),
      );
      await t.step("write once more", write);
      await t.step("Back closes it", () => t.page.goBack());
      await t.step("the map over the doc", openMap);
      await t.step("back to the thread", () => place("thread"));
      await doc("leave");
      await t.step("the map, to the room's chat", openMap);
      await t.step("the chat", () => place("chat"));
      await doc("search");
      await t.step("the map, to search", openMap);
      await t.step("search", () => tap("[data-phone-map-search]"));
      await t.step("Escape in the search", escape);
    },
  }),
  scenario({
    name: "phone bottom bar: the thread's actions",
    only: "phone",
    ...BAR,
    async run(t) {
      const { tap, openMap, place } = barOf(t),
        actions = () => tap("[data-phone-map-more]"),
        action = (id: string) => () => tap(`[data-phone-map-action="${id}"]`);
      await t.open(`/b/${t.world.site}?t=${t.world.threads.prices}`);
      await t.step("the map", openMap);
      await t.step("the actions", actions);
      await t.step("the button goes back", () => tap("[data-phone-map-back]"));
      await t.step("the actions again", actions);
      await t.step("copy the link", action("link"));
      await t.step("the map, to rename", openMap);
      await t.step("the actions, to rename", actions);
      await t.step("rename", action("rename"));
      await t.step("a new name", () =>
        see(t, "[data-thread-rename-input]").fill("Preços novos"),
      );
      await t.step("save it", () =>
        see(t, "[data-thread-rename-input]").press("Enter"),
      );
      await t.step("the map, to the threads", openMap);
      await t.step("the threads", () => place("threads"));
      await t.step("the + starts a thread", () =>
        tap("[data-phone-top-new-thread]"),
      );
    },
  }),
  scenario({
    name: "phone bottom bar: rooms",
    only: "phone",
    ...BAR,
    async run(t) {
      const { tap, openMap, place } = barOf(t);
      await t.open(`/b/${t.world.site}`);
      await t.step("the map, to the files", openMap);
      await t.step("the files", () => place("files"));
      await t.step("the map, to another room", openMap);
      await t.step("another room", async () => {
        await tap(`[data-phone-map-room="${t.world.shop}"]`);
        await t.page.locator("[data-inbox-empty]").first().waitFor();
      });
      await t.open(`/b/${t.world.dm}`, "a DM");
      await t.step("the map of a DM", openMap);
    },
  }),
  scenario({
    name: "rail",
    common: true,
    only: "desktop",
    covers: ["features/app-navigation", "features/rooms"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      const room = see(
        t,
        `[data-view="room-navigation"] [data-room-id="${t.world.shop}"]`,
      );
      await t.step("point at a room", () => room.hover());
      await t.step("the room's menu", () => room.click({ button: "right" }));
      await t.step("Escape closes the menu", () =>
        t.page.keyboard.press("Escape"),
      );
      await t.step("open the room", () => room.click());
      await t.step("close the welcome", async () => {
        await t.page
          .getByRole("dialog")
          .getByRole("button", { name: /^(Pular|Skip)$/ })
          .click();
      });
      await t.step("hide the threads", () =>
        t.page.keyboard.press("ControlOrMeta+Backslash"),
      );
      await t.step("walk with Tab", async () => {
        for (let i = 0; i < 6; i++) await t.page.keyboard.press("Tab");
      });
    },
  }),
  scenario({
    name: "side panel",
    only: "desktop",
    covers: [
      "features/room-shell",
      "features/room-layout",
      "features/documents",
      "features/people",
      "features/apps",
    ],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      for (const pane of ["people", "files", "doc", "apps", "reminders"])
        await t.step(`open ${pane}`, () => pressPane(t, pane));
      await t.step("close the panel", () =>
        see(t, "[data-side-panel-close]").click(),
      );
    },
  }),
  scenario({
    name: "search",
    covers: ["features/app-navigation"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      await t.step("open with the keyboard", async () => {
        await see(t, "[data-composer] textarea").focus();
        await t.page.keyboard.press("ControlOrMeta+KeyK");
        await see(t, "[data-search]").waitFor();
      });
      await t.step("type a word", async () => {
        await t.page.keyboard.type("preço");
        await t.page
          .locator("[data-search] [role=row]")
          .filter({ hasText: /preços/i })
          .first()
          .waitFor();
        await t.page.waitForTimeout(700);
      });
      await t.step("arrow down", () => t.page.keyboard.press("ArrowDown"));
      await t.step("nothing found", async () => {
        await see(t, "[data-search] input").fill("zzzzzz");
        await t.page.waitForTimeout(700);
      });
      await t.step("Escape gives the focus back", async () => {
        await t.page.keyboard.press("Escape");
        await t.page.keyboard.press("Escape").catch(() => {});
        await t.page.locator("[data-search]").waitFor({ state: "hidden" });
      });
      await t.step("open a result", async () => {
        await t.page.keyboard.press("ControlOrMeta+KeyK");
        await see(t, "[data-search]").waitFor();
        await t.page.keyboard.type("Loja");
        const row = t.page
          .locator("[data-search] [role=row] a")
          .filter({ hasText: /Loja virtual/ })
          .first();
        await row.waitFor();
        await t.page.waitForTimeout(700);
        await t.press(row);
        await t.page.waitForURL(new RegExp(t.world.shop));
      });
    },
  }),
  scenario({
    name: "search in the list",
    only: "desktop",
    covers: ["features/room-sidebar", "features/smart-inbox"],
    async run(t) {
      const box = () =>
        t.page
          .locator("[data-list-top-bar]:visible")
          .getByRole("textbox")
          .first();
      for (const path of [`/b/${t.world.site}`, "/"]) {
        await t.open(path);
        await t.step(
          `search in the list of ${path === "/" ? "the Inbox" : "the room"}`,
          async () => {
            await box().fill("preço");
            await t.page.waitForTimeout(900);
          },
        );
        await t.step("nothing found", async () => {
          await box().fill("zzzzzz");
          await t.page.waitForTimeout(900);
        });
        await t.step("Escape", () => t.page.keyboard.press("Escape"));
      }
    },
  }),
  scenario({
    name: "search in the room",
    only: "phone",
    covers: ["features/chat", "features/room-shell"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      await t.step("open the search", async () => {
        await t.press(see(t, "[data-phone-search]"));
        await see(
          t,
          "[data-room-search-field] input, input[data-room-search-field]",
        ).waitFor();
      });
      await t.step("search a word", async () => {
        await see(
          t,
          "[data-room-search-field] input, input[data-room-search-field]",
        ).fill("reunião");
        await see(t, "[data-search-hit]").waitFor();
      });
      await t.step("open a result", () => t.press(see(t, "[data-search-hit]")));
    },
  }),
  // Back and Forward with a file open over the Files sheet: the room's own bar, and the one bar of the flag.
  ...[false, true].map((bar) =>
    scenario({
      name: `phone files history${bar ? ": bottom bar" : ""}`,
      only: "phone",
      covers: [
        "features/files",
        "features/file-viewer",
        "features/room-layout",
      ],
      ...(bar ? { variables: BAR.variables } : {}),
      async run(t) {
        const { image, markdown } = t.world.files;
        const file = (id: string) =>
          t.press(see(t, `[data-view="files"] [data-file-id="${id}"]`));
        const shown = async (id: string) => {
          await see(t, `[data-file-viewer][data-file-id="${id}"]`).waitFor();
        };
        const sheet = async () => {
          await t.page
            .locator("[data-file-viewer][data-file-id]")
            .waitFor({ state: "hidden" });
          await see(t, '[data-view="files"] [data-file-id]').waitFor();
        };
        const back = async () => {
          await t.page.goBack();
          await sheet();
        };
        const forward = async (id: string) => {
          await t.page.goForward();
          await shown(id);
        };
        const length = () => t.page.evaluate(() => history.length);
        await t.open(`/b/${t.world.site}`);
        await t.step("the files", async () => {
          if (bar) {
            await barOf(t).openMap();
            await barOf(t).place("files");
          } else await openPane(t, "files");
          await sheet();
        });
        await t.step("open the image", async () => {
          await file(image);
          await shown(image);
        });
        await t.step("close it with its button", async () => {
          await t.page
            .getByRole("button", { name: /^(Fechar arquivo|Close file)$/ })
            .first()
            .tap();
          await sheet();
        });
        const before = await length();
        await t.step("Forward opens it again", () => forward(image));
        await t.step("Back shows the files", back);
        await t.step("Forward a second time", () => forward(image));
        await t.step("the history did not grow", async () => {
          const now = await length();
          if (now !== before) throw new Error(`${now} entries, not ${before}`);
        });
        await t.step("Back again", back);
        await t.step("open the text", async () => {
          await file(markdown);
          await shown(markdown);
        });
        await t.step("Escape closes the text", async () => {
          await t.page.keyboard.press("Escape");
          await sheet();
        });
        await t.step("Forward opens the text", () => forward(markdown));
        await t.step("Back from the text", back);
        await t.step("Back leaves the files", async () => {
          await t.page.goBack();
          await t.page
            .locator('[data-view="files"] [data-file-id]:visible')
            .first()
            .waitFor({ state: "hidden" });
        });
        await t.step("Forward after the files", async () => {
          await t.page.goForward();
          await sheet();
        });
      },
    }),
  ),
  scenario({
    name: "files",
    covers: ["features/files", "features/file-viewer"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      const { files } = t.world;
      await t.step("the files", async () => {
        await openPane(t, "files");
        await see(t, '[data-view="files"] [data-file-id]').waitFor();
      });
      for (const [name, id] of Object.entries(files)) {
        await t.step(`open the ${name}`, async () => {
          await t.press(see(t, `[data-view="files"] [data-file-id="${id}"]`));
          await t.page
            .locator("[data-file-viewer]:visible, [data-side-file]:visible")
            .first()
            .waitFor();
          await t.page.waitForTimeout(500);
        });
        await t.step(`go back from the ${name}`, async () => {
          await t.page.goBack();
          await t.page.waitForTimeout(300);
          if (!(await t.page.locator('[data-view="files"]:visible').count()))
            await openPane(t, "files");
        });
      }
    },
  }),
  scenario({
    name: "people",
    covers: ["features/people", "features/profile"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      await t.step("a person's card", () =>
        t.press(
          message(t, "Votei. Quem falta?")
            .getByRole("button", { name: "Clara Nunes", exact: true })
            .first(),
        ),
      );
      await t.step("Escape closes the card", () =>
        t.page.keyboard.press("Escape"),
      );
      await t.step("the people", async () => {
        await openPane(t, "people");
        await see(t, "[data-pane-people]").waitFor();
      });
      await t.step("invite", async () => {
        // Escape closed the pane too on a phone, where the button is in it.
        const button = see(t, "[data-room-invite-button]");
        if (!(await button.count())) {
          if (!(await t.page.locator("[data-pane-people]:visible").count()))
            await openPane(t, "people");
          await t.press(
            t.page
              .locator("[data-pane-people]:visible")
              .getByRole("button", { name: /Convidar|Invite/ })
              .first(),
          );
        } else await t.press(button);
        await see(t, "[data-invite-dialog]").waitFor();
      });
      await t.step("a wrong email", async () => {
        await see(t, "[data-invite-input]").fill("não é um email");
        await t.page.keyboard.press("Enter");
      });
    },
  }),
  scenario({
    name: "agents",
    covers: ["features/agents", "features/profile"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      if (t.phone)
        await t.step("the people and agents", () => openPane(t, "people"));
      const foot = see(t, "[data-agent-foot]");
      await t.step("my agents", () => foot.scrollIntoViewIfNeeded());
      await t.step("add an agent", () => t.press(see(t, "[data-agent-new]")));
      await t.step("Escape closes it", () => t.page.keyboard.press("Escape"));
    },
  }),
  scenario({
    name: "agent cards",
    covers: ["features/profile", "features/agents", "features/chat"],
    async run(t) {
      const { site, threads } = t.world;
      const agent = await t.as("ana").agent();
      await agent("read_room", { room_id: site });
      await agent("ack", {
        room_id: site,
        message_id: t.world.messages.plan,
        status: "doing",
        note: "Revendo os preços",
      });
      const bot = await t
        .as("ana")
        .http<{ id: string; token: string }>(`/api/books/${site}/bots`, {
          name: "avisos",
          url: "https://bot.example.test/deco",
        });
      await t
        .as("ana")
        .bot(bot, `${site}/post`, { text: "O site novo está no ar." });
      // Only a runner on a real computer says these. The app gets them as the server would send them.
      const at = NOW;
      await reportAgents(t, {
        context: { tokens: 62_000, window: 200_000, at, limits: null },
        more: {
          machine_name: "computador-1",
          usage: {
            five_hour: { pct: 42, resets_at: Math.round(at / 1000) + 7_200 },
            seven_day: { pct: 17, resets_at: Math.round(at / 1000) + 259_200 },
            at,
            account: { email: "dev@example.test", plan: "max", org: "Exemplo" },
          },
        },
      });
      const card = (key: string) =>
        t.page.locator(`[data-card-trigger${key}]:visible`).first();
      const content = t.page.locator("[data-card-content]:visible");
      const close = (name: string) =>
        t.step(name, () => t.page.keyboard.press("Escape"));
      await t.open(`/b/${site}?t=${threads.prices}`);
      await t.step("an agent's card", async () => {
        await t.press(card('$="/claude"'));
        await content.first().waitFor();
      });
      await t.step("its person", () =>
        t.press(content.first().locator("[data-card-trigger]:visible").first()),
      );
      await close("Escape closes the person");
      await close("Escape closes the agent");
      if (!t.phone)
        await t.step("open it with Enter", async () => {
          await card('$="/claude"').focus();
          await t.page.keyboard.press("Enter");
          await content.first().waitFor();
        });
      const agentCard = async () => {
        if (await content.count()) return;
        await t.press(card('$="/claude"'));
        await content.first().waitFor();
      };
      await agentCard();
      await t.step("turn it off in the card", async () => {
        await t.press(see(t, "[data-agent-card-switch]"));
        // The switch is off while the server answers, and the browser takes the focus away now and then. So the focus
        // of this step is not compared.
        await t.page.waitForTimeout(1000);
        await t.page.evaluate(() =>
          (document.activeElement as HTMLElement | null)?.blur(),
        );
      });
      await agentCard();
      await t.step("go to what it does", () =>
        t.press(see(t, "[data-agent-task]")),
      );
      await t.open(`/b/${site}`, "the room");
      await t.step("a person's card", async () => {
        // The newest one is on the screen. An older one needs a scroll, which does not always end at the same place.
        await t.press(
          message(t, "Votei. Quem falta?")
            .getByRole("button", { name: "Clara Nunes", exact: true })
            .first(),
        );
        await content.first().waitFor();
      });
      await t.step("write to the person", () =>
        t.press(see(t, "[data-card-dm]")),
      );
      await t.open(`/b/${site}`, "the room");
      await t.step("@chat's card", async () => {
        await t.press(card('="ai"'));
        await content.first().waitFor();
      });
      await close("Escape closes @chat");
      await t.step("a bot's card", async () => {
        await t.press(card('^="bot/"'));
        await content.first().waitFor();
      });
      await t.step("manage the bot", () =>
        t.press(see(t, "[data-card-manage]")),
      );
    },
  }),
  scenario({
    name: "the team's agents",
    covers: ["features/profile", "features/agents", "features/room-sidebar"],
    async run(t) {
      const { site } = t.world;
      const agent = await t.as("ana").agent();
      await agent("read_room", { room_id: site });
      const other = await t.as("bruno").agent();
      await other.switchOn(site);
      await other("read_room", { room_id: site });
      const now = NOW;
      const removed = (id: string, more: object) => ({
        id,
        name: id,
        kind: "claude",
        machine: "m1",
        machine_name: "computador-1",
        online: true,
        removed_at: now,
        server_now: now,
        ...more,
      });
      await reportAgents(t, {
        twin: "claude-9",
        more: {
          machine_name: "computador-1",
          usage: {
            five_hour: { pct: 88, resets_at: Math.round(now / 1000) + 7_200 },
            seven_day: { pct: 61, resets_at: Math.round(now / 1000) + 259_200 },
            at: now - 3 * 3_600_000,
            plan: "max",
          },
        },
        removing: [
          removed("claude-2", {}),
          removed("claude-3", { online: false }),
          removed("claude-4", { error: "a process still runs" }),
        ],
      });
      await t.open(`/b/${site}`);
      await t.step("the people", async () => {
        await openPane(t, "people");
        await see(t, "[data-pane-people]").waitFor();
      });
      // Your own says its usage in a card on a computer. On a phone, your own goes to your list.
      await t.step("the agents of a person", () => {
        const chip = see(
          t,
          `[data-pane-people] [data-team-chip="${t.phone ? "bruno" : "ana"}@example.test"]`,
        );
        return t.phone ? chip.tap() : chip.hover();
      });
    },
  }),
  scenario({
    name: "reminders",
    covers: ["features/reminders"],
    async run(t) {
      const { site } = t.world;
      await t.open(`/b/${site}`);
      await t.step("the reminders", async () => {
        await openPane(t, "reminders");
        await see(t, "[data-reminders-panel]").waitFor();
      });
      const create = () => t.press(see(t, "#remNew"));
      await t.step("a new one", create);
      await t.step("cancel", () => t.press(see(t, "#remCancel")));
      await t.step("new again", create);
      await t.step("write it", async () => {
        await see(t, '#remForm [name="name"]').fill("resumo-do-dia");
        await see(t, '#remForm [name="text"]').fill(
          "Todo dia às 8h: poste o que mudou.",
        );
      });
      const row = () => see(t, "[data-rem-open]");
      // No model answers here, so the server cannot read when it runs.
      await t.step("the server does not understand it", async () => {
        await t.press(see(t, "#remSave"));
        await see(t, "#remErr").waitFor();
      });
      // From here the answer is the one of a reminder that it understood.
      await t.page.route(/\/api\/books\/[^/]+\/files/, async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        const answer = (await (await t.forward(route)).json()) as {
          reminder?: object;
        };
        await route.fulfill({
          json: { ...answer, reminder: { ok: true, name: "resumo-do-dia" } },
        });
      });
      await t.step("save", async () => {
        await t.press(see(t, "#remSave"));
        await see(t, "#remForm").waitFor({ state: "hidden" });
      });
      await t.step("open it with the keyboard", async () => {
        await row().focus();
        await t.page.keyboard.press("Enter");
      });
      await t.step("close it with the keyboard", () =>
        t.page.keyboard.press("Enter"),
      );
      const power = see(t, "[data-rem-on]");
      if (await power.isEnabled())
        await t.step("turn it off", () => t.press(power));
      await t.step("edit", () => t.press(see(t, "[data-rem-edit]")));
      await t.step("save the new text", async () => {
        await see(t, '#remForm [name="text"]').fill(
          "Toda segunda às 9h: poste o que mudou.",
        );
        await t.press(see(t, "#remSave"));
        await see(t, "#remForm").waitFor({ state: "hidden" });
      });
      await t.step("delete", () => t.press(see(t, "[data-rem-del]")));
      await t.step("Escape keeps it", () => t.page.keyboard.press("Escape"));
      await t.step("yes, delete it", async () => {
        await t.press(see(t, "[data-rem-del]"));
        await t.press(
          t.page.locator('[role="alertdialog"]:visible').getByRole("button", {
            name: /^(Apagar lembrete|Delete reminder)$/,
          }),
        );
        await t.page
          .locator('[role="alertdialog"]:visible')
          .waitFor({ state: "hidden" });
      });
    },
  }),
  scenario({
    name: "profile settings",
    covers: ["features/profile", "features/account"],
    async run(t) {
      await t.open("/settings");
      const form = see(t, "[data-handle-settings]"),
        save = async (handle: string) => {
          await form.locator("#profile-handle").fill(handle);
          await t.page.keyboard.press("Enter");
          await t.page.waitForTimeout(600);
        };
      await t.step("a wrong @", () => save("a b!"));
      await t.step("a reserved @", () => save("todos"));
      await t.step("another person's @", () => save("bruno-reis"));
      await t.step("type again", () =>
        form.locator("#profile-handle").fill("ana"),
      );
      await t.step("a good @", () => save("ana-l"));
      const open = see(t, "[data-profile-settings] [role=switch]");
      // The saved @ changes the lines above for a moment. A press on a switch that moves does nothing.
      const turn = async (on: boolean) => {
        await t.page.waitForTimeout(1500);
        await t.press(open);
        await see(
          t,
          `[data-profile-settings] [role=switch][aria-checked=${on}]`,
        ).waitFor();
      };
      await t.step("the public page", () => turn(true));
      await t.step("not public", () => turn(false));
    },
  }),
  scenario({
    name: "the @ you type and a new answer of the account",
    covers: ["features/profile", "features/account"],
    async run(t) {
      let asked: string[] = [];
      await t.page.route("**/auth/profile/*", async (route) => {
        asked.push(decodeURIComponent(route.request().url().split("/").pop()!));
        await route.fallback();
      });
      const same = (what: string, now: unknown, wanted: unknown) => {
        const [a, b] = [now, wanted].map((value) => JSON.stringify(value));
        if (a !== b) throw new Error(`${what}: ${a}, not ${b}`);
      };
      // You come back to the page: it reads the account again, as a new object.
      const comeBack = async () => {
        const account = t.page.waitForResponse(
          (answer) => new URL(answer.url()).pathname === "/api/me",
        );
        await t.page.evaluate(() => {
          for (const state of ["hidden", "visible"]) {
            Object.defineProperty(document, "visibilityState", {
              configurable: true,
              get: () => state,
            });
            document.dispatchEvent(new Event("visibilitychange"));
          }
        });
        await account;
      };
      const handle = see(t, "#profile-handle"),
        typed = () =>
          handle.evaluate((input: HTMLInputElement) => [
            input.value,
            input.selectionStart,
            input.selectionEnd,
            document.activeElement === input,
          ]);
      await t.open("/settings");
      same("The profile at the start", asked, [PEOPLE.ana]);
      await t.step("type an @", async () => {
        await handle.fill("ana-nova");
        await handle.evaluate((input: HTMLInputElement) =>
          input.setSelectionRange(2, 5),
        );
      });
      await t.step("the same account again", async () => {
        // A profile is kept for a minute. After that, one more request would write over the field.
        await t.page.evaluate(() => {
          const now = Date.now.bind(Date);
          Date.now = () => now() + 120_000;
        });
        await comeBack();
      });
      same("The field", await typed(), ["ana-nova", 2, 5, true]);
      same("The profile of the same person", asked, [PEOPLE.ana]);
      asked = [];
      await t.page.route("**/api/me", async (route) => {
        if (route.request().method() !== "GET") return route.fallback();
        const me = (await (await t.forward(route)).json()) as Row;
        await route.fulfill({ json: { ...me, email: PEOPLE.bruno } });
      });
      await t.step("another person", async () => {
        await comeBack();
        await t.page.waitForFunction(
          () =>
            document.querySelector<HTMLInputElement>("#profile-handle")
              ?.value !== "ana-nova",
        );
      });
      same("The profile of another person", asked, [PEOPLE.bruno]);
    },
  }),
  scenario({
    name: "agent on and off",
    only: "desktop",
    covers: ["features/agents"],
    async run(t) {
      const agent = await t.as("ana").agent();
      await agent("read_room", { room_id: t.world.site });
      await t.open(`/b/${t.world.site}`);
      const power = () => see(t, "[data-agent-foot] [role=switch]");
      await t.step("turn it off", () => power().click());
      await t.step("turn it on", () => power().click());
    },
  }),
  scenario({
    name: "a room's picture that changes or does not come",
    // The rail with the rooms is only on a computer.
    only: "desktop",
    covers: ["lib/studio", "lib/components"],
    async run(t) {
      const icon = `/api/books/${t.world.site}/icon`,
        picture = see(t, `img[src*="${icon}"]`);
      let version = 1,
        online = true,
        asked: string[] = [];
      await t.page.route("**/api/me", async (route) => {
        if (route.request().method() !== "GET") return route.fallback();
        const me = (await (await t.forward(route)).json()) as Row;
        await route.fulfill({
          json: {
            ...me,
            books: (me.books as Row[]).map((room) =>
              room.id === t.world.site ? { ...room, icon: version } : room,
            ),
          },
        });
      });
      await t.page.route(`**${icon}*`, (route) => {
        asked.push(new URL(route.request().url()).search);
        return online
          ? route.fulfill({
              contentType: "image/svg+xml",
              headers: { "cache-control": "no-store" },
              body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#246"/></svg>',
            })
          : route.fulfill({ status: 503, body: "" });
      });
      /** You come back to the page: it reads the account again, so each room is a new object. */
      const comeBack = async () => {
        const account = t.page.waitForResponse(
          (answer) => new URL(answer.url()).pathname === "/api/me",
        );
        await t.page.evaluate(() => {
          for (const state of ["hidden", "visible"]) {
            Object.defineProperty(document, "visibilityState", {
              configurable: true,
              get: () => state,
            });
            document.dispatchEvent(new Event("visibilitychange"));
          }
        });
        await account;
      };
      const backOnline = () =>
        t.page.evaluate(() => window.dispatchEvent(new Event("online")));
      await t.open("/");
      await picture.waitFor();
      await t.step("the same picture again", comeBack);
      await t.step("another one that does not come", async () => {
        version = 2;
        online = false;
        await comeBack();
        await picture.waitFor({ state: "hidden" });
        // The mark waits a moment for the picture.
        await t.page.waitForTimeout(1000);
      });
      await t.step("back online", async () => {
        online = true;
        asked = [];
        await backOnline();
        await picture.waitFor();
        if (!asked.includes("?v=2")) throw new Error("It is not asked for");
      });
      await t.step("online again leaves it alone", async () => {
        asked = [];
        await backOnline();
        await t.page.waitForTimeout(500);
        if (asked.length)
          throw new Error("A picture that is here is asked for");
      });
    },
  }),
  scenario({
    name: "triage",
    covers: ["features/smart-inbox"],
    async run(t) {
      await t.open("/");
      if (t.phone)
        await t.step("the chat of the Inbox", () =>
          t.press(t.page.getByRole("button", { name: /^chat / }).first()),
        );
      await t.step("start", () =>
        t.press(
          t.page
            .getByRole("button", { name: /Triar agora|Triage now/ })
            .first(),
        ),
      );
      await t.step("Escape leaves it", () => t.page.keyboard.press("Escape"));
    },
  }),
  scenario({
    name: "pin a link",
    only: "desktop",
    covers: ["features/pins", "features/room-sidebar"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      await t.step("the form", () => t.press(see(t, "[data-pin-add]")));
      await t.step("not an address", async () => {
        await see(t, '[data-pin-form] [name="url"]').fill("não é um link");
        await t.page.keyboard.press("Enter");
      });
      await t.step("write the link", async () => {
        await see(t, '[data-pin-form] [name="url"]').fill(
          "https://painel.example.test/vendas",
        );
        await see(t, '[data-pin-form] [name="title"]').fill("Painel de vendas");
      });
      const pin = t.page
        .locator("[data-pin-id]:visible")
        .filter({ hasText: "Painel de vendas" })
        .first();
      await t.step("pin it", async () => {
        await t.page.keyboard.press("Enter");
        await pin.waitFor();
      });
      await t.step("its menu", async () => {
        await pin.click({ button: "right" });
        await see(t, "[data-pin-menu]").waitFor();
      });
      await t.step("take it out", async () => {
        await t.press(see(t, "[data-pin-unpin]"));
        // The menu was over a message, which has its own hover bar.
        await t.page.mouse.move(2, 2);
        await pin.waitFor({ state: "hidden" });
      });
    },
  }),
  scenario({
    name: "change a room",
    only: "desktop",
    covers: [
      "features/app-navigation",
      "features/rooms",
      "features/room-shell",
    ],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      const menu = async () => {
        await see(
          t,
          `[data-view="room-navigation"] [data-room-id="${t.world.site}"]`,
        ).click({ button: "right" });
        await see(t, "[data-room-menu]").waitFor();
      };
      await t.step("the room's menu", menu);
      await t.step("make it a favorite", () =>
        t.press(see(t, "[data-room-menu-favorite]")),
      );
      await menu();
      await t.step("edit the room", async () => {
        await t.press(see(t, "[data-room-menu-edit]"));
        await see(t, "#room-name").waitFor();
      });
      await t.step("another name", async () => {
        await see(t, "#room-name").fill("Site da primavera");
        await t.page.keyboard.press("Enter");
        await t.page.locator("#room-name").waitFor({ state: "hidden" });
      });
      await menu();
      await t.step("ask to archive", async () => {
        await t.press(see(t, "[data-room-menu-archive]"));
        await see(t, "[data-room-archive]").waitFor();
      });
      // No step: how many messages the list keeps while the notice and the system line push it is not steady. The
      // pages after it show what it did.
      await t.press(see(t, "[data-room-archive]").locator("button").last());
      await see(t, "[data-room-archived]").waitFor();
      await t.open(`/b/${t.world.site}`, "the archived room");
      await t.press(see(t, "[data-room-archived] button"));
      await t.page.locator("[data-room-archived]").waitFor({ state: "hidden" });
      await t.open(`/b/${t.world.site}`, "the restored room");
    },
  }),
  scenario({
    name: "remove a person",
    covers: ["features/people"],
    async run(t) {
      await t.open(`/b/${t.world.site}`);
      await t.step("the people", async () => {
        await openPane(t, "people");
        await see(t, "[data-pane-people]").waitFor();
      });
      const email = "clara@example.test";
      await t.step("ask to remove", async () => {
        const menu = t.page.locator(`[data-person-menu="${email}"]:visible`);
        if (await menu.count()) await t.press(menu.first());
        else
          await see(t, "[data-pane-people]")
            .getByText("Clara Nunes", { exact: true })
            .first()
            .hover();
        await t.press(see(t, `[data-remove="${email}"]`));
        await see(t, '[role="alertdialog"]').waitFor();
      });
      await t.step("remove", async () => {
        await t.press(
          see(t, '[role="alertdialog"]').getByRole("button", {
            name: /^(Remover|Remove)/,
          }),
        );
        await t.page
          .locator('[role="alertdialog"]:visible')
          .waitFor({ state: "hidden" });
      });
    },
  }),
  scenario({
    name: "settings",
    covers: [
      "features/account",
      "features/profile",
      "features/agents",
      "features/notifications",
      "features/pwa",
    ],
    async run(t) {
      await t.open("/settings");
      // A section counts as seen after one second: wait for it, so its request is always in the step.
      const seen = () => t.page.waitForTimeout(1500);
      const headings = await t.page
        .locator("[data-account] section[id]")
        .count();
      for (let index = 0; index < headings; index++)
        await t.step(`scroll to section ${index + 1}`, async () => {
          await t.page
            .locator("[data-account] section[id]")
            .nth(index)
            .evaluate((node) => node.scrollIntoView({ block: "start" }));
          await seen();
        });
      await t.step("change the name", async () => {
        const name = see(t, "#account-name");
        await name.fill("Ana L.");
        await t.page.keyboard.press("Enter");
        await seen();
      });
      await t.step("mark an agent", () =>
        t.press(see(t, "#agents [role=checkbox]")),
      );
      if (!t.phone)
        for (const section of ["agents", "cloud"])
          await t.step(`the sidebar's "${section}"`, async () => {
            await see(t, `[data-settings-nav] a[href="#${section}"]`).click();
            await seen();
          });
      await t.step("turn a switch", async () => {
        await t.press(see(t, "[data-auto-approve-setting] [role=switch]"));
        await seen();
      });
      if (!t.phone)
        await t.step("leave the settings", () =>
          t.press(
            see(t, "[data-settings-nav] li a, [data-settings-nav] li button"),
          ),
        );
    },
  }),
  scenario({
    name: "new things",
    covers: ["features/app-navigation", "features/rooms"],
    async run(t) {
      await t.open("/");
      const create = async () => {
        if (t.phone)
          await t.press(
            see(t, "[data-home-fab] button, button[data-home-fab]"),
          );
      };
      if (!t.phone) {
        await t.step("a new room", () =>
          t.page
            .getByRole("button", { name: /^(Nova sala|New room)$/ })
            .first()
            .click(),
        );
        await t.step("its name", () => t.page.keyboard.type("Sala do teste"));
        await t.step("Escape closes it", () => t.page.keyboard.press("Escape"));
      } else await t.step("the sheet", create);
      await t.open(`/b/${t.world.site}`, "a room");
      if (!t.phone)
        await t.step("a new thread", () =>
          see(t, "[data-room-new-thread-open]").click(),
        );
    },
  }),
  scenario({
    name: "other pages",
    covers: ["features/auth", "features/rooms", "features/profile"],
    async run(t) {
      await t.step("archived rooms", async () => {
        await t.page.goto(`${ORIGIN}/archived`);
        await t.page
          .getByText(/^(Nada arquivado|Nothing archived)/)
          .first()
          .waitFor();
      });
      await t.open("/login?out=1&next=/", "sign in");
      await t.open("/b/000000000000", "a room that does not exist");
      await t.open("/u/bruno-reis", "a public profile");
    },
  }),
  scenario({
    name: "requests",
    who: "davi",
    covers: ["features/app-navigation", "features/welcome"],
    async run(t) {
      await t.open("/", "home of a person with one room");
      await t.open(`/b/${t.world.site}`, "a room that asked for access");
      await t.open(`/b/${t.world.invited}`, "my room");
      await t.step("write", async () => {
        await field(t).fill("Olá!");
        await t.press(see(t, "[data-composer-send]"));
        await arrives(t, "Olá!");
      });
    },
  }),
];

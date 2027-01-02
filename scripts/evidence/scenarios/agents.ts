// Your own agents (edit one, its queue, the ones that are connected) and the bar over an app of the room.
import type { Driver } from "../driver";
import { NOW } from "../seed";
import { openPane, scenario, see } from "./tools";

type Row = Record<string, unknown>;
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const gone = (t: Driver, selector: string) =>
  t.page.locator(`${selector}:visible`).first().waitFor({ state: "hidden" });

/** This computer runs the person's agent: the runner's answers, and the room's agents as the server says them then.
 *  The test agent is not on a computer. */
async function onThisComputer(t: Driver) {
  await t.page.addInitScript(() => {
    const query = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = (wanted) =>
      String(wanted.name) === "local-network-access"
        ? Promise.resolve({ state: "granted" } as PermissionStatus)
        : query(wanted);
  });
  await t.page.route(/\/api\/books\/[^/]+\/agents(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await t.forward(route);
    const answer = (await response.json()) as Row;
    await route.fulfill({
      status: response.status,
      json: {
        ...answer,
        mine: ((answer.mine ?? []) as Row[]).map((row) => ({
          ...row,
          machine: "m_evidence",
          machine_name: "computador-1",
          managed: true,
        })),
      },
    });
  });
  const home = "/home/ana",
    runner = { folder: `${home}/site`, refuse: "", sent: [] as Row[] };
  await t.page.route("http://127.0.0.1:47321/**", async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname;
    const answer = (json: object, status = 200) =>
      route.fulfill({
        status,
        json,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "content-type",
        },
      });
    if (request.method() === "OPTIONS") return answer({});
    if (path === "/ping") return answer({ rooms: [t.world.site] });
    if (path === "/where")
      return answer({
        folder: runner.folder,
        home,
        suggestions: [`${home}/site`, `${home}/loja`],
        machine: "m_evidence",
        profile: "",
      });
    const body = request.postDataJSON() as Row;
    if (runner.refuse) return answer({ error: runner.refuse }, 400);
    if (typeof body.path === "string") runner.folder = body.path;
    return answer({
      folder: runner.folder,
      running: !body.restart,
      restarting: !!body.restart,
    });
  });
  return runner;
}

export default [
  scenario({
    name: "edit my agent",
    covers: ["features/agents"],
    async run(t) {
      const agent = await t.as("ana").agent();
      await agent("read_room", { room_id: t.world.site });
      const runner = await onThisComputer(t);
      const form = "[data-agent-edit-form]",
        folder = `${form} [data-folder-field] input`,
        // The list behind the dialog gets the picture a moment later.
        rowPicture = t.phone
          ? '[data-agent-foot="faces"] img'
          : "[data-agent-row-wrap] img";
      await t.open(`/b/${t.world.site}`);
      // On a phone the list is in a sheet of the person's own row.
      const list = async () => {
        if (!t.phone || (await see(t, "[data-agent-edit]").isVisible())) return;
        await t.press(
          see(t, `[data-pane-people] [data-team-chip="ana@example.test"]`),
        );
        await see(t, "[data-agent-edit]").waitFor();
      };
      const edit = async () => {
        await list();
        if (!t.phone)
          await t.page.locator("[data-agent-row-wrap]:visible").first().hover();
        await t.press(see(t, "[data-agent-edit]"));
        await see(t, folder).waitFor();
      };
      if (t.phone)
        await t.step("my agents", async () => {
          await openPane(t, "people");
          await list();
        });
      await t.step("edit it", edit);
      await t.step("another folder, from the list", () =>
        t.press(t.page.locator("[data-folder-suggestion]:visible").nth(1)),
      );
      runner.refuse = "missing";
      const save = () => t.press(see(t, "[data-agent-edit-save]"));
      await t.step("the folder does not exist", async () => {
        await save();
        await see(t, "[data-folder-error]").waitFor();
      });
      runner.refuse = "";
      await t.step("write the folder", () =>
        see(t, folder).fill("/home/ana/outra"),
      );
      await t.step("it runs in the old folder", async () => {
        await save();
        await see(t, "[data-folder-running]").waitFor();
      });
      await t.step("open it again there", async () => {
        await t.press(see(t, "[data-folder-restart]"));
        await gone(t, form);
      });
      // A phone's top bar draws the agent when the list is read again, some seconds later.
      if (t.phone)
        await t.step("it is back in the bar", () =>
          see(t, '[data-agent-foot="faces"] span').waitFor(),
        );
      await t.step("edit it again", edit);
      const profile = "[data-agent-profile] input";
      await t.step("another profile", () => see(t, profile).fill("~/.outro"));
      await t.step("it runs with the old profile", async () => {
        await save();
        await see(t, "[data-folder-running]").waitFor();
      });
      await t.step("open it with the new one", async () => {
        await t.press(see(t, "[data-folder-restart]"));
        await gone(t, form);
      });
      await t.step("edit it once more", edit);
      const choose = async (name: string, mimeType: string) => {
        const wait = t.page.waitForEvent("filechooser");
        await t.press(see(t, "[data-agent-picture]"));
        await (await wait).setFiles({ name, mimeType, buffer: PNG });
      };
      await t.step("not a picture", async () => {
        await choose("nota.txt", "text/plain");
        await see(t, `${form} [role=alert]`).waitFor();
      });
      await t.step("a picture", async () => {
        await choose("foto.png", "image/png");
        await see(t, "[data-agent-picture-remove]").waitFor();
        await see(t, rowPicture).waitFor();
      });
      await t.step("no picture", async () => {
        await t.press(see(t, "[data-agent-picture-remove]"));
        await gone(t, "[data-agent-picture-remove]");
        await gone(t, rowPicture);
        // The bin goes with the focus. Where the dialog puts it depends on which answer comes first: not compared.
        await see(t, "[data-agent-edit-name]").focus();
      });
      await t.step("a name that is not good", async () => {
        await see(t, "[data-agent-edit-name]").fill("a b!");
        await save();
        await see(t, `${form} [role=alert]`).waitFor();
      });
      await t.step("another name", async () => {
        await see(t, "[data-agent-edit-name]").fill("ajudante");
        await t.page.keyboard.press("Enter");
        await gone(t, form);
      });
    },
  }),
  scenario({
    name: "add an agent from my computers",
    covers: ["features/agents", "features/welcome"],
    async run(t) {
      const machine = (id: string, name: string, more: Row = {}) => ({
        id,
        name,
        kind: "herdr-app",
        online: true,
        seen_at: NOW - 3_600_000,
        on: true,
        kinds: { claude: "2.1.0", codex: "0.9.0" },
        ...more,
      });
      // The agents that come: the one that the person adds, which is starting, so the app reads the list again every
      // 10 s; then the one that the prompt connects.
      const more: Row[] = [];
      await t.page.route(/\/api\/books\/[^/]+\/agents(\?|$)/, async (route) => {
        if (route.request().method() !== "GET") return route.fallback();
        const response = await t.forward(route);
        const answer = (await response.json()) as Row,
          mine = (answer.mine ?? []) as Row[],
          rows = (answer.callable ?? []) as Row[];
        await route.fulfill({
          status: response.status,
          json: {
            ...answer,
            // By the server's clock they started now, in each read: a stage that does not end.
            mine: [
              ...mine,
              ...more.map((row) => ({
                ...mine[0],
                switched_at: mine[0]?.server_now ?? NOW,
                started_at: mine[0]?.server_now ?? NOW,
                ...row,
              })),
            ],
            callable: [
              ...rows,
              ...more.map(({ id, name, kind, machine: on }) => ({
                id,
                name,
                email: "ana@example.test",
                source: "agent",
                kind,
                machine: on,
                process: null,
                on: true,
                listening: false,
                context: null,
              })),
            ],
            machines: [
              machine("m_off", "antigo", { online: false }),
              machine("m_none", "vazio", { kinds: {} }),
              machine("m_one", "computador-1"),
              machine("m_two", "192.168.0.7", { kinds: { codex: "0.9.0" } }),
              machine("m_off2", "trabalho", { online: false }),
            ],
          },
        });
      });
      // What the server answers to each new agent, in order. The names that it was asked for are in the writes.
      let answers: number[] = [];
      await t.page.route(/\/api\/books\/[^/]+\/room-agents$/, (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        const status = answers.shift() ?? 500;
        if (status === 200)
          more.push({
            id: "a_new",
            name: "codex-3",
            kind: "codex",
            machine: "m_two",
            machine_name: "192.168.0.7",
            managed: true,
            online: true,
            on: true,
            ended: false,
            ran: false,
            listening: false,
            working: false,
            down_at: null,
          });
        return route.fulfill({
          status,
          json: status === 200 ? { ok: true, id: "a_new" } : { error: "no" },
        });
      });
      const wizard = "[data-agent-wizard]",
        bring = `${wizard} [data-agent-bring]`,
        way = `${wizard} [data-agent-way]`;
      await t.open(`/b/${t.world.site}`);
      if (t.phone)
        await t.step("the people and agents", () => openPane(t, "people"));
      const open = async () => {
        // On a phone the list may be in a sheet, over the row that opens the dialog: the last one is on top.
        await t.press(t.page.locator("[data-agent-new]:visible").last());
        await see(t, bring).waitFor();
      };
      await t.step("my computers", open);
      await t.step("the ones that are off", () =>
        t.press(see(t, "[data-agent-wizard-off]")),
      );
      await t.step("hide them", () =>
        t.press(see(t, "[data-agent-wizard-off]")),
      );
      answers = [500];
      await t.step("the server does not add it", async () => {
        await t.press(see(t, bring));
        await see(t, `${wizard} [role=alert]`).waitFor();
      });
      await t.step("by prompt", async () => {
        await t.press(see(t, way));
        await see(t, "[data-prompt-copy]").waitFor();
      });
      await t.step("the copy fails", async () => {
        await t.page.evaluate(() => {
          navigator.clipboard.writeText = () => Promise.reject(new Error("no"));
          navigator.share = undefined as never;
        });
        await t.press(see(t, "[data-prompt-copy]"));
      });
      await t.step("back to my computers", async () => {
        await t.press(see(t, way));
        await see(t, bring).waitFor();
      });
      answers = [409, 409, 200];
      await t.step("two names are in use", async () => {
        await t.press(t.page.locator(`${bring}:visible`).last());
        await gone(t, wizard);
      });
      await t.step("open it again", open);
      await t.step("by prompt again", async () => {
        await t.press(see(t, way));
        await see(t, "[data-prompt-copy]").waitFor();
      });
      await t.step("an agent arrives and closes it", async () => {
        more.push({
          id: "a_arrived",
          name: "claude-2",
          kind: "claude",
          machine: "m_one",
        });
        // It comes with the next read of the list.
        await t.page
          .locator(`${wizard}:visible`)
          .waitFor({ state: "hidden", timeout: 30_000 });
      });
    },
  }),
  scenario({
    name: "the queue of my agents",
    covers: ["features/agents"],
    async run(t) {
      const { site } = t.world,
        ana = t.as("ana");
      const agent = await ana.agent();
      await agent("read_room", { room_id: site });
      await agent("ack", {
        room_id: site,
        message_id: t.world.messages.plan,
        status: "doing",
        note: "Revendo os preços",
      });
      // Svelte warns of a value that is read after its part of the page is gone, now and then twice more or less.
      // The first warning stays, so one that is new or gone is still seen.
      await t.page.addInitScript(() => {
        const warn = console.warn;
        let told = false;
        console.warn = (...what: unknown[]) => {
          if (String(what[0]).endsWith("/e/derived_inert")) {
            if (told) return;
            told = true;
          }
          warn.apply(console, what);
        };
      });
      // The queue shows 4 until you ask for more.
      for (const what of ["preços", "rodapé", "busca", "menu", "login", "logo"])
        await ana.say(site, `Confere a parte: ${what}.`);
      await ana.commands(site, [
        { t: "approveRule.add", tool: "WebFetch", host: "example.test" },
        { t: "approveRule.add", tool: "WebSearch" },
      ]);
      await t.open(`/b/${site}`);
      const queue = "[data-agent-queue]";
      const toggle = () => t.press(see(t, "[data-agent-queue-toggle]"));
      const rows = t.page.locator(`${queue} section:first-child > div:visible`);
      await t.step("add an agent", async () => {
        if (t.phone) await openPane(t, "people");
        await t.press(see(t, "[data-agent-new]"));
        await see(t, "[data-agent-queue-toggle]").waitFor();
      });
      await t.step("the queue", async () => {
        await toggle();
        await rows.first().waitFor();
      });
      const more = t.page.locator(
        `${queue} section:first-child > button:visible`,
      );
      await t.step("more of it", async () => {
        await t.press(more);
        await rows.nth(5).waitFor();
      });
      await t.step("less of it", async () => {
        await t.press(more);
        await rows.nth(4).waitFor({ state: "hidden" });
      });
      await t.step("take one out", async () => {
        const before = await rows.first().innerText();
        await t.press(rows.first().getByRole("button").last());
        await t.page.waitForFunction(
          ([selector, text]) =>
            document.querySelector<HTMLElement>(selector!)?.innerText !== text,
          [`${queue} section:first-child > div`, before],
        );
      });
      const rules = t.page.locator("[data-approve-rule]:visible");
      await t.step("remove a rule", async () => {
        await t.press(rules.first().getByRole("button"));
        await rules.nth(1).waitFor({ state: "hidden" });
      });
      await t.step("close the queue", async () => {
        await toggle();
        await rows.first().waitFor({ state: "hidden" });
      });
      await t.step("open it again", async () => {
        await toggle();
        await rows.first().waitFor();
      });
      await t.step("go to the message", () =>
        t.press(rows.first().getByRole("button").first()),
      );
    },
  }),
  scenario({
    name: "connected agents",
    covers: ["features/agents", "features/account"],
    async run(t) {
      const day = 86_400_000;
      const grant = (id: string, client: string, used: number | null) => ({
        id,
        client,
        connected_at: NOW - 40 * day,
        used_at: used === null ? null : NOW - used * day,
      });
      let agents = [
          grant("g1", "Claude Code", 0),
          grant("g2", "Claude Code", 3),
          grant("g3", "Claude Code", 30),
          grant("g4", "Cursor", null),
        ],
        fail = true,
        refuse = true;
      await t.page.route(/\/api\/agents(\?|$)/, (route) =>
        fail
          ? route.fulfill({ status: 500, json: { error: "no" } })
          : route.fulfill({ json: { agents, last_used: NOW } }),
      );
      await t.page.route("**/api/agents/revoke", (route) => {
        if (refuse)
          return route.fulfill({ status: 500, json: { error: "no" } });
        const { ids } = route.request().postDataJSON() as { ids: string[] };
        const left = agents.filter(({ id }) => !ids.includes(id));
        const removed = agents.length - left.length;
        agents = left;
        return route.fulfill({ json: { ok: true, removed } });
      });
      const box = "[data-agent-settings]";
      const button = (name: RegExp) =>
        t.page.locator(`${box}:visible`).getByRole("button", { name });
      await t.open("/settings");
      await t.step("the list does not come", async () => {
        await see(t, `${box} [role=alert]`).waitFor();
        await see(t, box).evaluate((node) =>
          node.scrollIntoView({ block: "center" }),
        );
      });
      fail = false;
      await t.step("try again", async () => {
        await t.press(see(t, `${box} [role=alert] button`));
        await see(t, `${box} [role=checkbox]`).waitFor();
      });
      await t.step("take the mark off", () =>
        t.press(see(t, `${box} [role=checkbox][aria-checked=true]`)),
      );
      await t.step("mark the old ones", () =>
        t.press(button(/menos a mais|except the newest/i).first()),
      );
      const remove = button(/\(\d+\)$/);
      await t.step("remove them", async () => {
        await t.press(remove);
        await see(t, "[role=alertdialog]").waitFor();
      });
      const confirm = t.page
        .getByRole("alertdialog")
        .getByRole("button")
        .last();
      // The app does not know if it was done: it asks the person to look at the list first.
      await t.step("the server does not say if it did it", async () => {
        await t.press(confirm);
        await see(t, `${box} > div[role=status]`).waitFor();
      });
      await t.step("Escape closes the question", async () => {
        await t.page.keyboard.press("Escape");
        await gone(t, "[role=alertdialog]");
      });
      await t.step("I looked", async () => {
        await t.press(see(t, `${box} > div[role=status] button`));
        await gone(t, `${box} > div[role=status]`);
      });
      refuse = false;
      await t.step("remove them now", async () => {
        await t.press(remove);
        await t.press(confirm);
        await gone(t, "[role=alertdialog]");
      });
      await t.step("read the list again", () =>
        t.press(button(/atualizar|refresh/i).first()),
      );
      agents = [];
      await t.step("none is left", async () => {
        await t.press(button(/atualizar|refresh/i).first());
        await see(t, "[data-setup-instructions]").waitFor();
      });
    },
  }),
  scenario({
    name: "an app of the room",
    covers: ["features/apps"],
    // The server checks an HTML file before it takes it (../outside.ts answers).
    variables: {
      MODEL_JUDGE: "fixture/html",
      DECISION_API: "http://127.0.0.1:9/api/alpha/decisions",
    },
    async run(t) {
      const { site } = t.world;
      await t
        .as("ana")
        .upload(
          site,
          "apps/enquete.html",
          "text/html",
          "<!doctype html><title>Enquete</title><body style='margin:0;background:#fff;color:#111'><h1>Enquete</h1>",
        );
      // A link's token is new in each run: the page always gets the same one.
      let token = "";
      await t.page.route(/\/api\/share(\/|$)/, async (route) => {
        const method = route.request().method();
        if (method === "DELETE")
          return route.fulfill({
            json: await t
              .as("ana")
              .http(`/api/share/${token}`, undefined, "DELETE"),
          });
        if (method !== "POST") return route.fallback();
        const link = (await (await t.forward(route)).json()) as {
          token: string;
        };
        ({ token } = link);
        await route.fulfill({
          json: JSON.parse(JSON.stringify(link).replaceAll(token, "known")),
        });
      });
      const bar = "[data-app-bar]",
        menu = "[data-app-share-copy]";
      await t.open(`/b/${site}`);
      await t.step("the apps", async () => {
        await openPane(t, "apps");
        await see(t, '[data-room-app="enquete"]').waitFor();
      });
      await t.step("open it", async () => {
        // The app's own page comes with a form, after its bar.
        const page = t.page.waitForResponse(
          (answer) =>
            answer.request().method() === "POST" &&
            /\/files\/[^/]+$/.test(new URL(answer.url()).pathname),
        );
        await t.press(see(t, '[data-room-app="enquete"]'));
        await see(t, bar).waitFor();
        await page;
      });
      const share = () => t.press(see(t, `${bar} [data-app-share]`));
      await t.step("share it", async () => {
        await share();
        await see(t, menu).waitFor();
      });
      // Each answer has a notice, which leaves by itself.
      const notice = (words: RegExp) =>
        t.page.getByText(words).filter({ visible: true }).first();
      const said = {
        public: /^(Link copiado\. Qualquer|Link copied\. Anyone)/,
        private: /^(Link desativado|Link turned off)$/,
      };
      for (const to of ["public", "private"] as const) {
        await t.step(`who sees it: ${to}`, async () => {
          const option = `[data-app-share-option="${to}"]`;
          await t.press(see(t, option));
          await see(t, `${option}[aria-checked=true]:enabled`).waitFor();
          await notice(said[to]).waitFor();
        });
        await t.step(`${to}: the notice left`, () =>
          notice(said[to]).waitFor({ state: "hidden" }),
        );
      }
      await t.step("copy the link of the room", async () => {
        await t.press(see(t, '[data-app-share-copy="room"]'));
        await gone(t, menu);
        await notice(/^(Link copiado|Link copied)$/).waitFor();
      });
      await t.step("that notice left", () =>
        notice(/^(Link copiado|Link copied)$/).waitFor({ state: "hidden" }),
      );
      const pin = () =>
        t.page.locator(`${bar} button[aria-pressed]:visible`).first();
      for (const on of ["true", "false"])
        await t.step(on === "true" ? "pin it" : "unpin it", async () => {
          await t.press(pin());
          await see(t, `${bar} button[aria-pressed=${on}]:enabled`).waitFor();
        });
      await t.step("the whole screen", async () => {
        await t.press(see(t, "[data-app-expand]"));
        await see(t, "[data-app-stage]").waitFor();
      });
      await t.step("Escape leaves it", async () => {
        await t.page.keyboard.press("Escape");
        await gone(t, "[data-app-stage]");
      });
      await t.step("back to the apps", async () => {
        await t.press(see(t, `${bar} button`));
        await see(t, '[data-room-app="enquete"]').waitFor();
      });
    },
  }),
];

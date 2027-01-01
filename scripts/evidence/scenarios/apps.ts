// The apps of a room: its own HTML files, and the MCP servers that somebody connected.
import type { Route } from "@playwright/test";
import type { Driver } from "../driver";
import { openPane, scenario, see } from "./tools";

const gone = (t: Driver, selector: string) =>
  t.page.locator(`${selector}:visible`).first().waitFor({ state: "hidden" });

type Row = Record<string, unknown>;
const app = (tool: string, title: string, screen = true) => ({
  tool,
  title,
  description: `${title}: what it does, in one or two lines that a phone must cut`,
  screen,
});
/** No MCP server can be reached here: the page gets these answers. */
function connections(): Row[] {
  const one = {
    scope: "room",
    owner: "ana@example.test",
    mine: false,
    created_at: 1_700_000_000_000,
    auth: "identity",
    signed_in: false,
    tools: [
      { name: "a", description: "", read_only: true, app: true },
      { name: "b", description: "", read_only: false, app: false },
    ],
    context: {},
  };
  return [
    {
      ...one,
      id: "aaaaaaaaaaaa",
      title: "Loja",
      host: "loja.example.test",
      mine: true,
      signed_in: true,
      apps: [
        app("sales", "Vendas"),
        app("stock", "Estoque"),
        app("export", "Exportar", false),
      ],
    },
    {
      ...one,
      id: "bbbbbbbbbbbb",
      title: "Um servidor com um nome muito comprido para a lateral",
      host: "studio.example.test",
      scope: "me",
      studio_session: true,
      apps: [app("board", "Quadro", false)],
    },
    { ...one, id: "cccccccccccc", title: "Vazio", host: "c.test", apps: [] },
  ];
}

export default [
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
  scenario({
    name: "the connections of a room",
    covers: ["features/apps"],
    async run(t) {
      let list: Row[] = [];
      let answer: (route: Route) => Promise<void> | undefined = () => undefined;
      await t.page.route(/\/api\/books\/[^/]+\/connections(\/|$)/, (route) => {
        const method = route.request().method();
        const [, id, command] =
          /connections(?:\/([^/]+))?(?:\/([^/]+))?/.exec(
            new URL(route.request().url()).pathname,
          ) ?? [];
        if (method === "GET" && !id)
          return route.fulfill({ json: { connections: list } });
        const special = answer(route);
        if (special) return special;
        if (method === "DELETE") list = list.filter((one) => one.id !== id);
        if (command === "signout")
          list = list.map((one) =>
            one.id === id ? { ...one, signed_in: false } : one,
          );
        if (command === "identity")
          return route.fulfill({
            json: { direct: false, why: "signed_in" },
          });
        if (command === "refresh")
          return route.fulfill({
            json: {
              ok: true,
              connection: list.find((one) => one.id === id),
            },
          });
        return route.fulfill({ json: { ok: true, connection: null } });
      });
      const button = (name: RegExp, nth = 0) =>
        t.page
          .locator("[data-apps]")
          .getByRole("button", { name })
          .filter({ visible: true })
          .nth(nth);
      const card = '[data-connection-card="aaaaaaaaaaaa"]';
      const { site } = t.world;
      await t.open(`/b/${site}`);
      await t.step("no app yet", async () => {
        await openPane(t, "apps");
        await button(/^(Conectar app|Connect an app)$/).waitFor();
      });
      await t.step("the form", async () => {
        await t.press(button(/^(Conectar app|Connect an app)$/));
        await see(t, "[data-apps] form").waitFor();
      });
      await t.step("an address, for the room", async () => {
        await see(t, "[data-apps] form input").fill(
          "https://loja.example.test/mcp",
        );
        await t.press(
          t.page.locator("[data-apps] [role=radio]:visible").nth(1),
        );
      });
      const submit = () =>
        t.press(see(t, "[data-apps] form button[type=submit]"));
      await t.step("the server does not take it", async () => {
        answer = (route) =>
          route.fulfill({ status: 400, json: { error: "bad url" } });
        await submit();
        await see(t, "[data-apps] [role=alert]").waitFor();
      });
      await t.step("nobody knows if it was saved", async () => {
        answer = (route) =>
          route.fulfill({ status: 502, json: { error: "gateway" } });
        await submit();
        await button(/^(Tentar de novo|Try again)$/).waitFor();
      });
      await t.step("look again: three servers", async () => {
        answer = () => undefined;
        list = connections();
        await t.press(button(/^(Tentar de novo|Try again)$/));
        await see(t, card).waitFor();
      });
      await t.step("close the form", async () => {
        await t.press(button(/^(Cancelar|Cancel)$/));
        await gone(t, "[data-apps] form");
      });
      await t.step("all tools", async () => {
        await t.press(button(/^(ver todas|see all|show all|all)/i));
        await see(t, `${card} li:nth-child(3)`).waitFor();
      });
      await t.step("only the screens", async () => {
        await t.press(button(/^(só as telas|only|just|screens)/i));
        await gone(t, `${card} li:nth-child(3)`);
      });
      await t.step("read its tools again", async () => {
        const read = t.page.waitForResponse(
          (one) =>
            one.request().method() === "GET" &&
            one.url().endsWith("/connections"),
        );
        await t.press(button(/^(Atualizar|Refresh|Update)$/));
        await read;
        await see(t, `${card} header button:enabled`).waitFor();
      });
      await t.step("sign out", async () => {
        await t.press(see(t, `${card} p button`));
        await gone(t, `${card} p button`);
      });
      await t.step("remove it?", async () => {
        await t.press(button(/^(Remover|Remove)$/));
        await see(t, "[role=alertdialog]").waitFor();
      });
      await t.step("no", async () => {
        await t.page.keyboard.press("Escape");
        await gone(t, "[role=alertdialog]");
      });
      await t.step("open an app that the server refuses", async () => {
        answer = (route) =>
          route.fulfill({ status: 500, json: { error: "no" } });
        await t.press(see(t, `${card} li button`));
        await see(t, "[data-app-frame] [role=alert]").waitFor();
      });
      await t.step("sign in first", async () => {
        answer = (route) =>
          route.fulfill({ status: 401, json: { error: "no", sign_in: true } });
        await t.press(see(t, "[data-app-frame] [role=alert] button"));
        await see(t, '[data-app-frame] a[href*="/signin"]').waitFor();
      });
      await t.step("back to the list", async () => {
        answer = () => undefined;
        await t.press(see(t, "[data-app-bar] button"));
        await see(t, card).waitFor();
      });
      await t.step("yes, remove it", async () => {
        await t.press(button(/^(Remover|Remove)$/));
        await t.press(
          t.page
            .getByRole("alertdialog")
            .getByRole("button", { name: /^(Remover|Remove)$/ }),
        );
        await gone(t, card);
      });
    },
  }),
];

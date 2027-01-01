// What a message can hold (an app, a call), and what finds or links a message: the room's search and its links.
import type { Driver } from "../driver";
import { arrives, message, scenario, see } from "./tools";

const gone = (t: Driver, selector: string) =>
  t.page.locator(`${selector}:visible`).first().waitFor({ state: "hidden" });
/** A notice at the foot of the room comes, is recorded, and leaves by itself. */
async function copied(t: Driver, name: string, press: () => Promise<void>) {
  const notice = t.page
    .getByText(/^(Copiado|Copied)$/)
    .filter({ visible: true })
    .first();
  await t.step(name, async () => {
    await press();
    await notice.waitFor();
    // 2.5 s: the page rests when it is gone.
    await notice.waitFor({ state: "hidden" });
  });
}
const clipboard = (t: Driver) =>
  t.page.evaluate(() => navigator.clipboard.readText());

export default [
  scenario({
    name: "app card in a message",
    covers: ["features/chat", "features/apps"],
    // The server checks an HTML file before it takes it (../outside.ts answers).
    variables: {
      MODEL_JUDGE: "fixture/html",
      DECISION_API: "http://127.0.0.1:9/api/alpha/decisions",
    },
    async run(t) {
      const { site, threads } = t.world;
      const app = await t
        .as("bruno")
        .upload(
          site,
          "apps/enquete.html",
          "text/html",
          "<!doctype html><title>Enquete</title><body style='margin:0;background:#fff;color:#111'><h1>Enquete</h1>",
        );
      await t.as("bruno").say(site, "Respondam a enquete.", {
        thread: threads.footer,
        files: [app.id],
      });
      await t.open(`/b/${site}?t=${threads.footer}`);
      await arrives(t, "Respondam a enquete.");
      const card = (mark: string) =>
        message(t, "Respondam a enquete.")
          .locator(`[data-room-app-${mark}]:visible`)
          .first();
      // The app's own page comes with a form, after its bar.
      const open = async (mark: string) => {
        const page = t.page.waitForResponse(
          (answer) =>
            answer.request().method() === "POST" &&
            /\/files\/[^/]+$/.test(new URL(answer.url()).pathname),
        );
        await t.press(card(mark));
        await see(t, "[data-app-bar]").waitFor();
        await page;
      };
      await t.step("the card", () => card("open").scrollIntoViewIfNeeded());
      await t.step("open it", () => open("open"));
      // A phone has no "beside".
      if (!t.phone) {
        await t.open(`/b/${site}?t=${threads.footer}`, "the thread again");
        await t.step("open it beside", () => open("beside"));
      }
      await t.open(`/b/${site}?t=${threads.footer}`, "the thread once more");
      await t.step("expand it", () => open("expand"));
    },
  }),
  scenario({
    name: "call line: refuse and join",
    // Any id: the call service is a stand-in (../outside.ts).
    variables: {
      REALTIME_SFU_APP_ID: "evidence",
      REALTIME_SFU_APP_SECRET: "evidence",
    },
    covers: ["features/chat", "features/call"],
    async run(t) {
      const dm = `/api/books/${t.world.dm}/call`;
      const line = '[data-call-line="on"], [data-call-line]';
      await t.open(`/b/${t.world.dm}`);
      let session = "";
      const ring = async () => {
        ({ session } = await t
          .as("bruno")
          .http<{ session: string }>(`${dm}/join`, {}));
        await see(t, "[data-call-ringing]").waitFor();
      };
      await t.step("it rings in the conversation", ring);
      await t.step("refuse", async () => {
        await t.press(see(t, "[data-call-ringing] [data-ring-decline]"));
        await gone(t, "[data-call-ringing]");
        await see(t, line).waitFor();
      });
      await t.step("Bruno hangs up", async () => {
        await t.as("bruno").http(`${dm}/leave`, { session });
        await gone(t, "[data-call-line-join]");
      });
      // The server refuses the person's own join: no sound or camera in this check.
      let asked = 0;
      await t.page.route(/\/call\/join(\?|$)/, async (route) => {
        asked++;
        await route.fulfill({ status: 500, json: { error: "no" } });
      });
      await t.step("Bruno calls again", ring);
      await t.step("answer", async () => {
        await t.press(see(t, "[data-call-ringing] [data-ring-answer]"));
        for (let left = 40; !asked && left; left--)
          await t.page.waitForTimeout(100);
        if (!asked) throw new Error("The answer did not ask for the call");
      });
      await t.as("bruno").http(`${dm}/leave`, { session });
    },
  }),
  scenario({
    name: "room search: people, threads and a failure",
    only: "phone",
    covers: ["features/chat", "features/room-shell"],
    async run(t) {
      const box = () => see(t, "[data-room-search-field] input");
      await t.open(`/b/${t.world.site}`);
      await t.step("open the search", async () => {
        await t.press(see(t, "[data-phone-search]"));
        await box().waitFor();
      });
      await t.step("threads and messages", async () => {
        await box().fill("preço");
        await see(t, "[data-search-thread]").waitFor();
        await see(t, "[data-search-hit]").waitFor();
        await gone(t, "[data-room-search] [role=status] svg");
      });
      await t.step("the people", async () => {
        await t.press(see(t, "[data-search-people]"));
        await see(t, "[data-search-person-option]").waitFor();
      });
      await t.step("look for a person", async () => {
        await see(t, "[data-search-people-list] input").fill("bru");
      });
      await t.step("only Bruno's", async () => {
        await t.press(see(t, "[data-search-person-option]"));
        await see(t, "[data-search-person]").waitFor();
        await gone(t, "[data-room-search] [role=status] svg");
      });
      await t.step("everyone again", async () => {
        await t.press(see(t, "[data-search-person] button"));
        await gone(t, "[data-search-person]");
        await see(t, "[data-search-thread]").waitFor();
      });
      await t.step("nothing found", async () => {
        await box().fill("zzzzzz");
        await see(t, "[data-room-search] ol > li").waitFor();
      });
      let refuse = true;
      await t.page.route("**/search?**", (route) =>
        refuse
          ? route.fulfill({ status: 500, json: { error: "no" } })
          : route.fallback(),
      );
      await t.step("the server does not answer", async () => {
        await box().fill("rodapé");
        await see(t, "[data-search-error]").waitFor();
      });
      refuse = false;
      await t.step("try again", async () => {
        await t.press(see(t, "[data-search-error] button"));
        await gone(t, "[data-search-error]");
        await gone(t, "[data-room-search] [role=status] svg");
      });
      await t.step("clear it", () => t.press(see(t, "[data-search-clear]")));
      await t.step("open a thread", async () => {
        await box().fill("rodapé");
        await t.press(see(t, "[data-search-thread]"));
        await gone(t, "[data-room-search]");
      });
    },
  }),
  scenario({
    name: "list search: a person",
    only: "desktop",
    covers: ["features/chat", "features/list-pills", "features/room-sidebar"],
    async run(t) {
      const bar = "[data-list-top-bar]";
      const rest = () => t.page.waitForTimeout(900);
      await t.open(`/b/${t.world.site}`);
      await t.step("the people", async () => {
        await see(t, `${bar} [data-search-people]`).click();
        await see(t, "[data-search-person-option]").waitFor();
      });
      await t.step("nobody has that name", () =>
        see(t, "[data-search-people-list] input").fill("zzzz"),
      );
      await t.step("only Bruno's", async () => {
        await see(t, "[data-search-people-list] input").fill("bru");
        await t.page.keyboard.press("Enter");
        await see(t, `${bar} [data-search-person]`).waitFor();
        await rest();
      });
      await t.step("with a word", async () => {
        await see(t, `${bar} input`).fill("colunas");
        await rest();
      });
      await t.step("Backspace takes the person out", async () => {
        await see(t, `${bar} input`).fill("");
        await t.page.keyboard.press("Backspace");
        await gone(t, `${bar} [data-search-person]`);
        await rest();
      });
    },
  }),
  scenario({
    name: "links of the room and of a thread",
    only: "desktop",
    covers: ["features/room-sidebar", "features/room-shell"],
    async run(t) {
      const { site, threads } = t.world;
      const expectLink = async (end: string) => {
        const link = await clipboard(t);
        if (!link.includes(end)) throw new Error(`Copied ${link}`);
      };
      await t.open(`/b/${site}`);
      await copied(t, "the room's link", () =>
        see(t, "[data-main-copy-link]").click(),
      );
      await expectLink(`/b/${site}`);
      await t.step("the webhooks", async () => {
        await see(t, "[data-main-hooks]").click();
        await see(t, "[data-hooks] [data-hook-new]").waitFor();
      });
      await t.step("Escape closes them", async () => {
        await t.page.keyboard.press("Escape");
        await gone(t, "[data-hooks]");
      });
      await t.open(`/b/${site}?t=${threads.footer}`, "a thread");
      await copied(t, "the thread's link", () =>
        see(t, "[data-thread-copy-link]").click(),
      );
      await expectLink(threads.footer);
    },
  }),
];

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

type Agent = Awaited<ReturnType<ReturnType<Driver["as"]>["agent"]>>;
/** The agent asks, and its person answers in the room: the question becomes a line of the chat. */
async function answered(
  t: Driver,
  agent: Agent,
  thread: string,
  text: string,
  choices: string[],
) {
  const room_id = t.world.site;
  const made = (await agent("post", {
    room_id,
    thread,
    text,
    choices,
    model: "Claude",
  })) as { id?: number; message_id?: number };
  const asked = made.id ?? made.message_id;
  if (!asked) throw new Error(`No id: ${JSON.stringify(made)}`);
  await t
    .as("ana")
    .commands(room_id, [
      { t: "msg", thread, text: choices[0]!, reply_to: asked },
    ]);
}
/** One second of silence. */
function silence() {
  const rate = 8000,
    sound = new Uint8Array(44 + rate).fill(128),
    view = new DataView(sound.buffer);
  const word = (at: number, text: string) =>
    [...text].forEach((letter, i) =>
      view.setUint8(at + i, letter.charCodeAt(0)),
    );
  word(0, "RIFF");
  view.setUint32(4, 36 + rate, true);
  word(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  word(36, "data");
  view.setUint32(40, rate, true);
  return sound;
}

export default [
  // A fresh page for each way to open it: a phone comes back to the pane that was open.
  ...(["open", "beside", "expand"] as const).map((way) =>
    scenario({
      name: `app card in a message: ${way}`,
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
        await t.step("open it", () => open(way));
      },
    }),
  ),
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
  scenario({
    name: "lines of events and of answers",
    covers: ["features/chat", "features/composer"],
    async run(t) {
      const { site, threads } = t.world,
        thread = threads.prices;
      // Else the server approves each permission by itself.
      await t.as("ana").http("/api/me/auto-approve", { on: false });
      const agent = await t.as("ana").agent();
      await agent("read_room", { room_id: site });
      for (const tool of [
        "WebFetch",
        "WebFetch",
        "mcp__figma__get_file",
        "Bash",
      ])
        await answered(
          t,
          agent,
          thread,
          `⏸ Seu Claude pede permissão: **${tool}**\nAbrir example.test`,
          ["Aprovar", "Negar"],
        );
      await t.as("bruno").say(site, "Agora as perguntas.", { thread });
      await answered(
        t,
        agent,
        thread,
        "❓ Seu Claude pergunta · **Planos**\nQual plano vem primeiro?",
        ["Mensal", "Anual"],
      );
      await agent("post", {
        room_id: site,
        thread,
        text: "🚀 No ar · abc1234",
        card: {
          root: "c",
          elements: {
            c: {
              type: "Card",
              props: { title: "🚀 No ar · abc1234" },
              children: ["a"],
            },
            a: { type: "Actions", children: ["g"] },
            g: {
              type: "LinkButton",
              props: {
                label: "Commit",
                url: "https://github.com/example/site/commit/abc1234",
              },
            },
          },
        },
        model: "Claude",
      });
      const line = () => see(t, "[data-system-trigger]"),
        list = "[data-system-popover]";
      await t.open(`/b/${site}?t=${thread}`, "the answers and the events");
      await line().waitFor();
      if (!t.phone) {
        await t.step("the list on hover", async () => {
          await line().hover();
          await see(t, list).waitFor();
        });
        await t.step("the pointer leaves", async () => {
          await t.page.mouse.move(2, 2);
          await gone(t, list);
        });
      }
      await t.step("the list by a press", async () => {
        await t.press(line());
        await see(t, list).waitFor();
      });
      await t.step("Escape closes it", async () => {
        await t.page.keyboard.press("Escape");
        await gone(t, list);
      });
      await t.step("open it again", async () => {
        await t.press(line());
        await see(t, list).waitFor();
      });
      await t.step("a press outside closes it", async () => {
        // Not the message over the line: the list covers it.
        await t.press(message(t, "O preço anual está certo?"));
        await gone(t, list);
      });
    },
  }),
  scenario({
    name: "a page of an agent in a message",
    covers: ["features/chat", "features/apps"],
    variables: {
      MODEL_JUDGE: "fixture/html",
      DECISION_API: "http://127.0.0.1:9/api/alpha/decisions",
    },
    async run(t) {
      const { site, threads } = t.world,
        thread = threads.footer;
      const agent = await t.as("ana").agent();
      await agent("read_room", { room_id: site });
      await agent("post", {
        room_id: site,
        thread,
        text: "Veja as colunas.",
        html: "<!doctype html><title>Colunas</title><body style='margin:0;background:#fff;color:#111'><button id=ask style='height:60px' onclick=\"decoChat.send('Gostei das colunas.')\">Gostei</button>",
        model: "Claude",
      });
      const embed = "[data-chat-embed]";
      /** The button in the page: its frame can be in another frame. */
      const ask = async () => {
        for (let left = 60; left; left--) {
          for (const frame of t.page.frames()) {
            const button = frame.locator("#ask");
            if (await button.count().catch(() => 0)) return button;
          }
          await t.page.waitForTimeout(200);
        }
        throw new Error("The page of the agent did not open");
      };
      await t.open(`/b/${site}?t=${thread}`);
      await t.step("the page is there", async () => {
        await arrives(t, "Veja as colunas.");
        await see(t, embed).scrollIntoViewIfNeeded();
        await see(t, `${embed} iframe[aria-busy=false]`).waitFor();
        await ask();
      });
      const question = `${embed} [role=group]`;
      await t.step("it asks to write as you", async () => {
        await t.press(await ask());
        await see(t, question).waitFor();
      });
      // With the question the message is long: what its fold clips takes no press.
      await t.step("open the long message", () =>
        t.press(see(t, "[data-message-fold-toggle][aria-expanded=false]")),
      );
      await t.step("refuse", async () => {
        await t.press(t.page.locator(`${question} button:visible`).last());
        await gone(t, question);
      });
      await t.step("it asks again, and may", async () => {
        await t.press(await ask());
        await t.press(see(t, `${question} button`));
        await arrives(t, "Gostei das colunas.");
      });
    },
  }),
  scenario({
    name: "a sound file in a message",
    covers: ["features/chat"],
    async run(t) {
      const { site, threads } = t.world,
        bruno = t.as("bruno");
      const file = await bruno.upload(
        site,
        "toque.wav",
        "audio/wav",
        silence(),
      );
      await t.open(`/b/${site}?t=${threads.footer}`);
      await t.step("the player", async () => {
        await bruno.say(site, "O toque novo.", {
          thread: threads.footer,
          files: [file.id],
        });
        await arrives(t, "O toque novo.");
        // Its length shows when the browser has read the file.
        await t.page.waitForFunction(() =>
          [...document.querySelectorAll("audio")].some(
            (player) => player.readyState > 0,
          ),
        );
      });
    },
  }),
  scenario({
    name: "thread row: a draft and its status",
    only: "desktop",
    covers: ["features/room-sidebar", "features/composer"],
    async run(t) {
      const { site, threads } = t.world;
      await t.open(`/b/${site}?t=${threads.footer}`);
      await t.step("write and do not send", () =>
        see(t, "[data-composer] textarea").fill("Três colunas, com"),
      );
      await t.open(`/b/${site}?t=${threads.prices}`, "another thread");
      await t.step("the statuses", async () => {
        await see(t, "[data-epic-bar-actions] button").click();
        await see(t, '[role="menu"]').waitFor();
      });
      await t.step("in review", async () => {
        await t.page.keyboard.press("ArrowDown");
        await t.page.keyboard.press("ArrowDown");
        await t.page.keyboard.press("Enter");
        await gone(t, '[role="menu"]');
      });
      await t.open("/", "the Inbox");
    },
  }),
];

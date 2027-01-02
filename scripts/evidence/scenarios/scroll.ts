// Where the chat stands: each step measures the scroll, the rows on the screen, the unread line and the ↓ button, in
// pixels. A picture alone does not say by how much a row moved, nor what is off the screen.
import type { Driver, Scenario } from "../driver";
import { picture } from "../seed";
import { ORIGIN } from "../server";
import { arrives, field, openPane, scenario, see } from "./tools";

const covers = [
  "features/chat",
  "features/chat-viewport",
  "features/room-scope",
  "features/room-shell",
];
const CHAT = "[data-room-chat]";

/** Ends when the chat stands still: the same scroll, height and rows in 15 frames, one after the other. */
const still = (t: Driver) =>
  t.page.evaluate(
    (selector) =>
      new Promise<void>((done, fail) => {
        const until = performance.now() + 8000;
        let last = "",
          same = 0;
        const look = () => {
          const chat = document.querySelector(selector),
            now = chat
              ? [
                  chat.scrollTop,
                  chat.scrollHeight,
                  chat.clientHeight,
                  chat.querySelectorAll("[data-chat-row]").length,
                  chat.querySelectorAll("[data-chat-arrive]").length,
                ].join()
              : "";
          same = now && now === last ? same + 1 : 0;
          last = now;
          if (same >= 15) done();
          else if (performance.now() > until)
            fail(new Error(`The chat does not stand still: ${now}`));
          else requestAnimationFrame(look);
        };
        look();
      }),
    CHAT,
  );

async function places(t: Driver) {
  await still(t);
  return t.page.evaluate((selector) => {
    const chat = document.querySelector(selector)!,
      box = chat.getBoundingClientRect(),
      top = (node: Element) =>
        Math.round(node.getBoundingClientRect().top - box.top),
      rows = [...chat.querySelectorAll<HTMLElement>("[data-chat-row]")],
      line = chat.querySelector<HTMLElement>("[data-unread-divider]"),
      latest = chat.querySelector<HTMLElement>("[data-chat-latest]");
    return [
      `chat: ${Math.round(box.width)} × ${Math.round(box.height)} at ${Math.round(box.top)}`,
      `scroll: ${Math.round(chat.scrollTop)} of ${chat.scrollHeight}, ${Math.round(chat.scrollHeight - chat.scrollTop - chat.clientHeight)} from the end`,
      `↓: ${latest ? `${latest.dataset.chatLatestCount} new` : "hidden"}`,
      `unread line: ${line ? `${line.dataset.unreadCount} messages, at ${top(line)}` : "none"}`,
      `rows: ${rows.length}, ${rows.at(0)?.dataset.chatRow} to ${rows.at(-1)?.dataset.chatRow}`,
      ...rows
        .filter((row) => {
          const { top: start, bottom: end } = row.getBoundingClientRect();
          return end > box.top && start < box.bottom;
        })
        .map(
          (row) =>
            `row ${row.dataset.chatRow}: at ${top(row)}, ${Math.round(row.getBoundingClientRect().height)} high`,
        ),
    ];
  }, CHAT);
}
/** A step that measures where the chat stands after it. */
const step = (
  t: Driver,
  name: string,
  action: () => Promise<unknown>,
  more: () => Promise<string[]> = async () => [],
) =>
  t.step(name, action, {
    measure: async () => [...(await places(t)), ...(await more())],
  });
const open = (t: Driver, room: string) =>
  step(t, "open the room", async () => {
    await t.page.goto(`${ORIGIN}/b/${room}`);
    await see(t, "[data-chat-row]").waitFor();
  });

const chatNow = <T>(t: Driver, read: (chat: Element) => T) =>
  t.page.locator(CHAT).evaluate(read);
const scrollTop = (t: Driver) => chatNow(t, (chat) => chat.scrollTop);

/** The wheel over the chat. Then the pointer leaves: a chat under it does not follow what grows (surface.ts). */
async function wheel(t: Driver, by: number) {
  const from = await scrollTop(t);
  await t.page.locator(CHAT).hover({ position: { x: 20, y: 200 } });
  await t.page.mouse.wheel(0, by);
  await t.page.waitForFunction(
    ([selector, was]) => document.querySelector(selector)!.scrollTop !== was,
    [CHAT, from] as const,
  );
  await still(t);
  await t.page.mouse.move(2, 2);
}
/** Up until `found`, one wheel at a time. */
async function upUntil(t: Driver, found: () => boolean | Promise<boolean>) {
  for (let turn = 0; turn < 40; turn++) {
    if (await found()) return;
    if (await scrollTop(t)) await wheel(t, -900);
    else await still(t);
  }
  throw new Error("Not found above");
}
/** Goes to another place of the app with no new page, as a press on a link does. */
const goTo = (t: Driver, path: string) =>
  t.page.evaluate((href) => {
    const link = document.createElement("a");
    link.href = href;
    link.dataset.nav = "";
    document.body.append(link);
    link.click();
    link.remove();
  }, path);
const toShop = async (t: Driver) => {
  await goTo(t, `/b/${t.world.shop}`);
  await arrives(t, "consegue ver o frete");
};
const toSite = async (t: Driver, text: string) => {
  await goTo(t, `/b/${t.world.site}`);
  await arrives(t, text);
};

const line = (name: string, n: number) =>
  n % 3
    ? `${name} ${n}.`
    : `${name} ${n}. Um texto mais longo, que ocupa mais de uma linha no telefone e no computador quando o painel está aberto, para as linhas não terem todas a mesma altura.`;
/** Writes in the project room before the page opens, and everybody has read it. */
async function history(t: Driver, count: number) {
  for (let n = 1; n <= count; n++)
    await t.as(n % 4 ? "bruno" : "clara").say(t.world.site, line("Antes", n));
  await allRead(t);
}
async function allRead(t: Driver) {
  for (const who of ["ana", "bruno", "clara"] as const)
    await t.as(who).http(`/api/books/${t.world.site}/read`, {});
}
const says = (t: Driver, text: string) => t.as("bruno").say(t.world.site, text);

/** The number on the ↓ button, or null without the button. */
const below = (t: Driver) =>
  chatNow(
    t,
    (chat) =>
      chat.querySelector<HTMLElement>("[data-chat-latest]")?.dataset
        .chatLatestCount ?? null,
  );
/** Does it, and waits until the ↓ button has another number. */
async function counted(t: Driver, action: () => Promise<unknown>) {
  const was = await below(t);
  await action();
  await t.page.waitForFunction(
    ([selector, before]) => {
      const button = document
        .querySelector(selector)!
        .querySelector<HTMLElement>("[data-chat-latest]");
      return !!button && button.dataset.chatLatestCount !== before;
    },
    [CHAT, was] as const,
  );
}

/** Waits until the copy of the room on the device has this text (web/features/room-cache/store.ts). */
const saved = (t: Driver, room: string, text: string) =>
  t.page.evaluate(
    ([id, wanted]) =>
      new Promise<void>((done, fail) => {
        const until = performance.now() + 10_000,
          opening = indexedDB.open("deco-room-cache");
        opening.onerror = () => fail(new Error("No saved rooms"));
        opening.onsuccess = () => {
          const db = opening.result;
          const look = () => {
            const read = db.transaction("rooms").objectStore("rooms").get(id);
            read.onsuccess = () => {
              const has = JSON.stringify(read.result ?? "").includes(wanted);
              if (!has && performance.now() < until) setTimeout(look, 100);
              else {
                db.close();
                if (has) done();
                else fail(new Error(`The saved room does not have: ${wanted}`));
              }
            };
          };
          look();
        };
      }),
    [room, text] as const,
  );
/** Holds the background read of a closed room's news. */
async function holdNews(t: Driver) {
  const held: (() => Promise<void>)[] = [];
  let open = false;
  await t.page.route("**/api/rpc", (route) => {
    if (open || !route.request().postData()?.includes("messages.getMany"))
      return route.fallback();
    held.push(() => route.fallback());
  });
  return async () => {
    open = true;
    if (!held.length) throw new Error("The app did not read the news behind");
    for (const go of held) await go();
  };
}

const OLDER = "**/api/books/*/messages?*";
/** Holds the next page of older messages, and scrolls up until the app asks for it. */
async function askOlder(t: Driver) {
  let asked = false;
  t.page.on("request", (request) => {
    const url = new URL(request.url());
    if (/\/api\/books\/[^/]+\/messages$/.test(url.pathname)) asked = true;
  });
  await upUntil(t, () => asked);
}

/** A phone's keyboard covers the foot of the visual viewport only, as on an iPhone. Chromium has none. */
const fakeKeyboard = (t: Driver) =>
  t.page.addInitScript(() => {
    const real = window.visualViewport!,
      fake = new EventTarget();
    let covered = 0;
    for (const key of [
      "width",
      "offsetLeft",
      "offsetTop",
      "pageLeft",
      "pageTop",
      "scale",
    ] as const)
      Object.defineProperty(fake, key, { get: () => real[key] });
    Object.defineProperty(fake, "height", {
      get: () => real.height - covered,
    });
    for (const type of ["resize", "scroll"])
      real.addEventListener(type, () => fake.dispatchEvent(new Event(type)));
    Object.defineProperty(window, "visualViewport", { get: () => fake });
    Reflect.set(window, "fakeKeyboard", (px: number) => {
      covered = px;
      fake.dispatchEvent(new Event("resize"));
    });
  });
async function keyboard(t: Driver, px: number) {
  await t.page.evaluate(
    (covered) => Reflect.get(window, "fakeKeyboard")(covered),
    px,
  );
  await t.page
    .locator("html[data-keyboard]")
    .waitFor({ state: px ? "attached" : "detached" });
}
const phoneKeyboard = (
  name: string,
  variables?: Record<string, string>,
): Scenario => ({
  name,
  only: "phone",
  variables,
  covers: [...covers, "features/phone-bar", "features/composer"],
  async run(t) {
    await fakeKeyboard(t);
    await history(t, 20);
    await open(t, t.world.site);
    await step(t, "tap the field", async () => {
      await field(t).tap();
      await t.page.waitForFunction(() =>
        document.activeElement?.matches("[data-composer] textarea"),
      );
    });
    await step(t, "the keyboard comes", () => keyboard(t, 320));
    await step(t, "a message comes over the keyboard", async () => {
      await says(t, "Cheguei com o teclado aberto.");
      await arrives(t, "Cheguei com o teclado aberto.");
    });
    await step(t, "the field grows", () =>
      field(t).fill("uma\nduas\ntrês\nquatro"),
    );
    await step(t, "the keyboard goes", () => keyboard(t, 0));
    await step(t, "read above", () => wheel(t, -500));
    await step(t, "the keyboard comes while you read above", async () => {
      await field(t).tap();
      await keyboard(t, 320);
    });
    await step(t, "it goes again", () => keyboard(t, 0));
  },
});

export default [
  scenario({
    name: "scroll: older messages",
    covers,
    async run(t) {
      // The chat says "Reconectando" when a page of older messages takes 10 seconds. This one waits for two steps, and
      // they take longer than that on a slow machine only. Each other timer of 10 seconds in the page gets longer too.
      await t.page.addInitScript(() => {
        const real = window.setTimeout;
        Reflect.set(
          window,
          "setTimeout",
          (done: TimerHandler, ms?: number, ...rest: unknown[]) =>
            real(done, ms === 10_000 ? 120_000 : ms, ...rest),
        );
      });
      await history(t, 110);
      await open(t, t.world.site);
      await step(t, "read above", () => wheel(t, -700));
      const comes = await t.hold(OLDER);
      await step(t, "up to what the server has", () => askOlder(t));
      // Away from the very top: there the browser holds no row in its place.
      await step(t, "read on while it loads", () => wheel(t, 260));
      await step(t, "the older page comes", async () => {
        const first = () =>
            chatNow(t, (chat) =>
              Number(
                chat.querySelector<HTMLElement>("[data-chat-row]")!.dataset
                  .chatRow,
              ),
            ),
          was = await first();
        await comes();
        await t.page.waitForFunction(
          ([selector, before]) =>
            Number(
              document
                .querySelector(selector)!
                .querySelector<HTMLElement>("[data-chat-row]")!.dataset.chatRow,
            ) < before,
          [CHAT, was] as const,
        );
      });
      await step(t, "up to the first message", () =>
        upUntil(
          t,
          async () =>
            !(await scrollTop(t)) &&
            !(await t.page.locator("[data-chat-older]").count()),
        ),
      );
    },
  }),
  scenario({
    name: "scroll: new messages",
    // The ↓ button glides, and a new row opens its height.
    motion: true,
    covers,
    async run(t) {
      await history(t, 30);
      await open(t, t.world.site);
      await step(t, "read far above", () => wheel(t, -1600));
      await step(t, "one comes below", () =>
        counted(t, () => says(t, "Veio uma.")),
      );
      await step(t, "two more come below", async () => {
        await counted(t, () => says(t, "Veio a segunda."));
        await counted(t, () => says(t, "Veio a terceira."));
      });
      let glides = false;
      await step(
        t,
        "press ↓",
        async () => {
          const from = await scrollTop(t);
          await chatNow(t, (chat) => {
            const seen: number[] = [];
            Reflect.set(window, "__glide", seen);
            chat.addEventListener("scroll", () => seen.push(chat.scrollTop));
          });
          await t.press(see(t, "[data-chat-latest]"));
          await arrives(t, "Veio a terceira.");
          await see(t, "[data-chat-latest]").waitFor({ state: "hidden" });
          await still(t);
          const to = await scrollTop(t),
            seen = await t.page.evaluate(
              () => Reflect.get(window, "__glide") as number[],
            );
          // Places between the start and the end: it did not go there at once.
          glides =
            new Set(seen.filter((top) => top > from && top < to - 2)).size > 2;
        },
        async () => [`glides: ${glides}`],
      );
      await step(t, "one comes at the end", async () => {
        await says(t, "Veio no fim.");
        await arrives(t, "Veio no fim.");
      });
      await step(t, "send yours from above", async () => {
        await wheel(t, -900);
        await field(t).fill("Mandei de cima.");
        await t.press(see(t, "[data-composer-send]"));
        await arrives(t, "Mandei de cima.");
      });
    },
  }),
  scenario({
    name: "scroll: late pictures",
    covers,
    async run(t) {
      const clara = t.as("clara"),
        { site } = t.world;
      const show = async (name: string, color: [number, number, number]) => {
        const { id } = await clara.upload(
          site,
          `${name}.png`,
          "image/png",
          picture(640, 400, color),
        );
        const comes = await t.hold(`**/files/${id}*`);
        await clara.say(site, `Foto: ${name}`, { files: [id] });
        return async () => {
          await comes();
          await t.page.waitForFunction((alt) => {
            const image = [...document.images].find((one) => one.alt === alt);
            return !!image?.complete && image.naturalWidth > 0;
          }, `${name}.png`);
        };
      };
      await history(t, 12);
      const above = await show("acima", [70, 110, 160]);
      for (let n = 1; n <= 14; n++) await says(t, line("Entre", n));
      const last = await show("fim", [160, 90, 70]);
      await allRead(t);
      await open(t, site);
      await step(t, "the picture at the end comes", last);
      let under = async () => {};
      await step(t, "a message with a picture", async () => {
        under = await show("abaixo", [80, 140, 90]);
        await arrives(t, "Foto: abaixo");
      });
      const over = () =>
        t.page
          .locator("[data-chat-row]")
          .filter({ hasText: "Foto: acima" })
          .last();
      const ends = () =>
        over().evaluate(
          (row, selector) =>
            Math.round(
              row.getBoundingClientRect().bottom -
                document.querySelector(selector)!.getBoundingClientRect().top,
            ),
          CHAT,
        );
      // A phone draws few rows: the one with the picture is there only after a scroll to the top of them.
      await step(t, "read above", async () => {
        await wheel(t, -250);
        await upUntil(t, async () => !!(await over().count()));
        // Fully over the reader: a picture that is partly on the screen moves what is under it.
        const end = await ends();
        if (end > -20) await wheel(t, end + 20);
      });
      const where = async () => [
        `the row with the picture over the reader ends at ${await ends()}`,
      ];
      await step(t, "the picture under the reader comes", () => under(), where);
      await step(t, "the picture over the reader comes", above, where);
      await step(t, "back to the end", () => wheel(t, 4000));
    },
  }),
  // The app reads the news of a closed room behind, into the copy on the device. The chat draws other rows when the
  // room opens before that read ends, so each order has its scenario: the copy has all the news, a part or none.
  ...(["all", "part", "none"] as const).map((copy) =>
    scenario({
      name: {
        all: "scroll: unread line",
        part: "scroll: unread line, part of the copy",
        none: "scroll: unread line, late copy",
      }[copy],
      covers,
      async run(t) {
        const { site } = t.world;
        await history(t, 20);
        for (let n = 1; n <= 30; n++) await says(t, line("Nova", n));
        await open(t, site);
        await step(t, "another room", () => toShop(t));
        let first = 0;
        await step(t, "back to what came", async () => {
          let comes = copy === "none" ? await holdNews(t) : async () => {};
          first = await says(t, "Primeira de depois.");
          for (let n = 2; n <= 25; n++) {
            await says(t, line("Depois", n));
            if (copy !== "part" || n !== 14) continue;
            await saved(t, site, line("Depois", n));
            comes = await holdNews(t);
          }
          await says(t, "A última de depois.");
          if (copy === "all") await saved(t, site, "A última de depois.");
          await goTo(t, `/b/${site}`);
          await see(t, "[data-unread-divider]").waitFor();
          await arrives(t, "Primeira de depois.");
          await comes();
        });
        await step(t, "one more comes", () =>
          counted(t, () => says(t, "Mais uma no fim.")),
        );
        await step(t, "the first unread one is deleted", async () => {
          await t.as("bruno").commands(site, [{ t: "msg.delete", id: first }]);
          await t.page
            .locator("[data-chat-message]")
            .filter({ hasText: "Primeira de depois." })
            .waitFor({ state: "detached" });
        });
        await step(t, "to the end", () =>
          t.press(see(t, "[data-chat-latest]")),
        );
      },
    }),
  ),
  scenario(phoneKeyboard("scroll: phone keyboard")),
  scenario(
    phoneKeyboard("scroll: phone keyboard, bottom bar", {
      PHONE_BOTTOM_BAR: "on",
    }),
  ),
  scenario({
    name: "scroll: leave the room",
    // A row opens its height only with animations.
    motion: true,
    covers,
    async run(t) {
      await history(t, 110);
      await open(t, t.world.site);
      await step(t, "leave while a row comes", async () => {
        // In the page: from here, the row can have ended before the press.
        await t.page.evaluate((href) => {
          const watch = new MutationObserver(() => {
            if (!document.querySelector("[data-chat-arrive]")) return;
            watch.disconnect();
            const link = document.createElement("a");
            link.href = href;
            link.dataset.nav = "";
            document.body.append(link);
            link.click();
            link.remove();
          });
          watch.observe(document.body, {
            subtree: true,
            childList: true,
            attributes: true,
          });
        }, `/b/${t.world.shop}`);
        await says(t, "Veio na saída.");
        await arrives(t, "consegue ver o frete");
      });
      await step(t, "back", () => toSite(t, "Veio na saída."));
      await step(t, "one comes below the reader", async () => {
        await wheel(t, -1600);
        await counted(t, () => says(t, "Veio embaixo."));
      });
      await step(t, "leave from above", () => toShop(t));
      await step(t, "back to the end", () => toSite(t, "Veio embaixo."));
      const comes = await t.hold(OLDER);
      await step(t, "leave while older messages load", async () => {
        await askOlder(t);
        await toShop(t);
      });
      await step(t, "they come in the other room", comes);
      await step(t, "back again", () => toSite(t, "Veio embaixo."));
    },
  }),
  scenario({
    name: "scroll: side panel",
    only: "desktop",
    covers: [...covers, "features/room-layout"],
    async run(t) {
      await history(t, 40);
      await open(t, t.world.site);
      const close = async () => {
        await see(t, "[data-side-panel-close]").click();
        await see(t, "[data-side-panel-close]").waitFor({ state: "hidden" });
        await t.page.mouse.move(2, 2);
      };
      await step(t, "open the doc at the end", () => openPane(t, "doc"));
      await step(t, "a message comes beside it", async () => {
        await says(t, line("Ao lado", 3));
        await arrives(t, "Ao lado 3.");
      });
      await step(t, "close it at the end", close);
      await step(t, "read above", () => wheel(t, -900));
      await step(t, "open the doc while you read", () => openPane(t, "doc"));
      await step(t, "one comes below", () =>
        counted(t, () => says(t, "Embaixo, com o painel.")),
      );
      await step(t, "close it while you read", close);
    },
  }),
];

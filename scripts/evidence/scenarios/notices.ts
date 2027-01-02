// What the app tells a person outside the rooms: the alerts of this device, the offers of an app, a new version, and the
// agents that wait for an answer.
import type { Driver } from "../driver";
import { scenario, see } from "./tools";

type Row = Record<string, unknown>;
/** What the browser says about notifications. `answer` is what the person chooses in the browser's own question. */
type Device = {
  permission?: NotificationPermission;
  answer?: NotificationPermission;
  unsupported?: boolean;
  userAgent?: string;
  platform?: string;
};

/** A browser with notifications and push. The real ones need a service worker and an outside push service, and the
 *  evidence has neither. It stays for each page of the scenario; `as` changes it for the next page. */
async function alertsOf(t: Driver, first: Device = {}) {
  const prepare = (now: Device) => {
    const page = window as unknown as Record<string, unknown>;
    let permission = now.permission ?? "default",
      subscribed = false;
    for (const key of ["userAgent", "platform"] as const)
      if (now[key])
        Object.defineProperty(navigator, key, {
          configurable: true,
          value: now[key],
        });
      else Reflect.deleteProperty(navigator, key);
    class Alert extends EventTarget {
      static get permission() {
        return permission;
      }
      static async requestPermission() {
        return (permission = now.answer ?? "granted");
      }
      close() {}
    }
    if (now.unsupported) delete page.Notification;
    else page.Notification = Alert;
    const subscription = {
      endpoint: "https://push.example.test/ana",
      unsubscribe: async () => !(subscribed = false),
      toJSON: () => ({
        endpoint: "https://push.example.test/ana",
        keys: { p256dh: "cDI1NmRo", auth: "YXV0aA" },
      }),
    };
    const registration = {
      scope: new URL("/", location.origin).href,
      active: { scriptURL: new URL("/sw.js", location.origin).href },
      update: async () => undefined,
      pushManager: {
        getSubscription: async () => (subscribed ? subscription : null),
        subscribe: async () => ((subscribed = true), subscription),
      },
    };
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: Object.assign(new EventTarget(), {
        controller: null,
        ready: Promise.resolve(registration),
        register: async () => registration,
        getRegistration: async () => registration,
        getRegistrations: async () => [registration],
      }),
    });
  };
  await t.page.addInitScript(prepare, first);
  return {
    /** Each script also runs after the ones before it, so the last one decides. */
    as: (next: Device) => t.page.addInitScript(prepare, next),
  };
}

/** The server's push routes. The key is a real P-256 point's length; nothing is sent. */
async function pushServer(t: Driver) {
  const answers = { key: "QUJD" as string | null, sent: 1 };
  let held: (() => void) | null = null,
    hold = false;
  await t.page.route("**/api/push/*", async (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    if (name === "key") {
      if (hold) await new Promise<void>((open) => (held = open));
      return route.fulfill({ json: { key: answers.key, fcm: false } });
    }
    return route.fulfill({
      json: name === "test" ? { ok: true, sent: answers.sent } : { ok: true },
    });
  });
  return {
    answers,
    hold: () => void (hold = true),
    release: () => {
      hold = false;
      held?.();
    },
  };
}

/** Changes the account's answer, as another version or another computer of the person does. */
const account = (t: Driver, change: (me: Row) => Row) =>
  t.page.route(/\/api\/me(\?|$)/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await t.forward(route);
    const me = (await response.json()) as Row;
    await route.fulfill({ status: response.status, json: change(me) });
  });

const alerts = "[data-notifications]";
async function openAlerts(t: Driver, name: string) {
  await t.open("/settings", name);
  await t.step(`${name}: this device`, async () => {
    const row = see(t, alerts);
    await row.waitFor();
    await row.evaluate((node) => node.scrollIntoView({ block: "center" }));
  });
}

export default [
  scenario({
    name: "alerts of this device",
    covers: ["features/notifications", "features/pwa", "features/account"],
    async run(t) {
      await alertsOf(t);
      const push = await pushServer(t);
      const power = () => see(t, `${alerts} [role=switch]`),
        on = (value: boolean) =>
          see(t, `${alerts} [role=switch][aria-checked=${value}]`).waitFor();
      await openAlerts(t, "never asked");
      push.hold();
      await t.step("turn them on: it waits", async () => {
        await t.press(power());
        await see(t, `${alerts} [role=status]`).waitFor();
      });
      await t.step("they are on", async () => {
        push.release();
        await see(t, `${alerts} [role=status]`).waitFor({ state: "hidden" });
        await on(true);
      });
      await t.step("turn them off", async () => {
        await t.press(power());
        await on(false);
      });
      push.answers.sent = 0;
      await t.step("the test does not arrive", async () => {
        await t.press(power());
        await see(t, `${alerts} [role=alert]`).waitFor();
      });
      push.answers.sent = 1;
      await t.step("try again", async () => {
        await t.press(see(t, `${alerts} [role=alert] button`));
        await see(t, `${alerts} [role=alert]`).waitFor({ state: "hidden" });
        await on(true);
      });
      await t.step("off again", async () => {
        await t.press(power());
        await on(false);
      });
      push.answers.key = null;
      await t.step("the server has no key", async () => {
        await t.press(power());
        await see(t, `${alerts} [role=status]`).waitFor();
      });
      const sound = see(t, "[data-sound]");
      await t.step("the sound off", async () => {
        await t.press(sound);
        await see(t, "[data-sound][aria-checked=false]").waitFor();
      });
      await t.step("the sound on", async () => {
        await t.press(sound);
        await see(t, "[data-sound][aria-checked=true]").waitFor();
      });
      await t.step("the browser saves nothing", async () => {
        await t.page.evaluate(() => {
          const save = Storage.prototype.setItem;
          Storage.prototype.setItem = function (key, value) {
            if (key === "vb.sound") throw new Error("full");
            save.call(this, key, value);
          };
        });
        await t.press(sound);
        await see(t, "[role=alert]:near([data-sound])").waitFor();
      });
    },
  }),
  // One page each: on a phone a second visit to the settings draws its "back" button sooner or later.
  scenario({
    name: "alerts blocked",
    covers: ["features/notifications", "features/pwa"],
    async run(t) {
      await alertsOf(t, { permission: "denied" });
      await openAlerts(t, "blocked");
      await t.step("how to allow", () => t.press(see(t, `${alerts} summary`)));
    },
  }),
  scenario({
    name: "alerts with no support",
    covers: ["features/notifications"],
    async run(t) {
      await alertsOf(t, { unsupported: true });
      await openAlerts(t, "no support");
    },
  }),
  scenario({
    name: "alerts on an iPhone",
    covers: ["features/notifications", "features/pwa"],
    async run(t) {
      await alertsOf(t, {
        userAgent:
          "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      });
      await openAlerts(t, "an iPhone");
      await t.step("how to install", () =>
        t.press(see(t, `${alerts} summary`)),
      );
    },
  }),
  scenario({
    name: "alerts refused",
    covers: ["features/notifications"],
    async run(t) {
      await alertsOf(t, { answer: "denied" });
      await pushServer(t);
      await openAlerts(t, "never asked");
      await t.step("say no to the browser", async () => {
        await t.press(see(t, `${alerts} [role=switch]`));
        await see(t, `${alerts} summary`).waitFor();
      });
    },
  }),
  scenario({
    name: "offer of notifications",
    covers: [
      "features/notifications",
      "features/user-center",
      "features/room-shell",
    ],
    motion: true,
    async run(t) {
      await alertsOf(t);
      await pushServer(t);
      const row = "[data-notify-offer]";
      // A computer has the row in a room's sidebar; a phone has it over its list of chats.
      const place = t.phone ? "/" : `/b/${t.world.site}`;
      const gone = () =>
        t.page.locator(`${row}:visible`).waitFor({ state: "hidden" });
      await t.open(place, "the offer");
      await t.step("the row", async () => {
        await see(t, row).waitFor();
        if (!t.phone) await see(t, row).hover();
      });
      await t.step("not now", async () => {
        await t.press(see(t, `${row} button`));
        await gone();
      });
      await t.step("another browser", async () => {
        await t.page.evaluate(() => localStorage.removeItem("vb.notifyAsked"));
        await t.page.reload();
        await see(t, row).waitFor();
      });
      await t.step("turn them on", async () => {
        await t.press(t.page.locator(`${row}:visible button`).last());
        await gone();
      });
    },
  }),
  scenario({
    name: "offer of the app",
    covers: ["features/user-center", "features/pwa", "features/download"],
    async run(t) {
      if (t.phone) {
        await t.open("/", "the offer of the Android app");
        await t.step("close it", async () => {
          await t.press(see(t, "[data-install] button"));
          await t.page
            .locator("[data-install]:visible")
            .waitFor({ state: "hidden" });
        });
        return;
      }
      const device = await alertsOf(t, { platform: "MacIntel" });
      await t.page.route("**/api/me/app", (route) =>
        route.fulfill({ json: { app: false, desktop: false } }),
      );
      const offer = "[data-app-offer]",
        room = `/b/${t.world.site}`;
      await t.open(room, "a Mac");
      await t.step("the row", () => see(t, offer).hover());
      await t.step("copy the line", async () => {
        await see(t, `${offer} button`).waitFor();
        await t.page.locator(`${offer} button:visible`).last().click();
        await see(t, `${offer} :text-matches("^(Copiado|Copied)$")`).waitFor();
      });
      await device.as({ platform: "Linux x86_64" });
      await t.open(room, "Linux");
      await t.step("the line cannot be copied", async () => {
        await t.page.evaluate(() => {
          navigator.clipboard.writeText = () => Promise.reject(new Error("no"));
        });
        await t.page.locator(`${offer} button:visible`).last().click();
        await see(t, `${offer} :text("curl")`).waitFor();
      });
      await device.as({ platform: "Win32" });
      await t.open(room, "Windows");
      await t.step("hide it", async () => {
        await see(t, offer).hover();
        await see(t, `${offer} button`).click();
        await t.page.locator(`${offer}:visible`).waitFor({ state: "hidden" });
      });
      await t.open(room, "the next visit");
    },
  }),
  scenario({
    name: "a new version",
    covers: ["features/user-center", "features/room-shell", "features/home"],
    async run(t) {
      const notes = {
        version: "1.11.222",
        pt: ["Links de sala abrem no app", "Busca mais rápida"],
        en: ["Room links open in the app", "Faster search"],
        pt_desc: ["Um toque leva à conversa.", ""],
        en_desc: ["One tap goes to the conversation.", ""],
      };
      let has = true;
      // The row comes in a step of its own: it moves what is under it.
      let show = () => {};
      const hold = () => new Promise<void>((open) => (show = open));
      let ready = hold();
      await t.page.route("**/auth/app", async (route) => {
        await ready;
        await route.fulfill({
          json: {
            version: notes.version,
            tag: `v${notes.version}`,
            assets: {},
            notes: has ? [notes] : [],
          },
        });
      });
      await account(t, (me) => ({ ...me, v: "evidence-next" }));
      const place = t.phone ? "/" : `/b/${t.world.site}`,
        dialog = '[data-view="whats-new"]';
      const toggle = () => see(t, "[data-release-toggle]");
      const closed = () =>
        t.page.locator(`${dialog}:visible`).waitFor({ state: "hidden" });
      const read = async () => {
        await t.press(toggle());
        await see(t, dialog).waitFor();
      };
      await t.open(place, "the row");
      await t.step("its notes", async () => {
        show();
        await toggle().waitFor();
      });
      await t.step("what is new", read);
      await t.step("later", async () => {
        await t.press(see(t, `${dialog} button:not([data-whats-new-update])`));
        await closed();
      });
      await t.step("again, and Escape", async () => {
        await read();
        await t.page.keyboard.press("Escape");
        await closed();
      });
      await t.step("open it again", read);
      await t.step("update now", async () => {
        await Promise.all([
          t.page.waitForEvent("load"),
          t.press(see(t, "[data-whats-new-update]")),
        ]);
        await see(t, "[data-update-now]").waitFor();
      });
      has = false;
      ready = hold();
      await t.open(place, "a version with no notes");
      await t.step("the row with no notes", async () => {
        show();
        await see(t, "[data-update-now]").waitFor();
      });
      await t.step("the whole row updates", async () => {
        await Promise.all([
          t.page.waitForEvent("load"),
          t.press(see(t, "[data-update-now]")),
        ]);
        await see(t, "[data-update-now]").waitFor();
      });
    },
  }),
  scenario({
    name: "agents that wait",
    only: "desktop",
    covers: [
      "features/user-center",
      "features/waits",
      "features/notifications",
      "features/agents",
    ],
    motion: true,
    async run(t) {
      const { site, shop, threads } = t.world;
      const agent = await t.as("ana").agent();
      const shortcut = "[data-inbox-shortcut]";
      await agent("read_room", { room_id: site });
      await t.open(`/b/${shop}`, "another room");
      // The first visit to a room of another person, with an agent.
      const welcome = t.page.getByRole("dialog");
      await t.step("the welcome", () => welcome.first().waitFor());
      for (const page of [2, 3, 4])
        await t.step(`the welcome, page ${page}`, () =>
          welcome.getByRole("button", { name: /^(Próximo|Next)$/ }).click(),
        );
      await t.step("go in", async () => {
        await welcome
          .getByRole("button", { name: /^(Entrar na sala|Enter the room)$/ })
          .click();
        await welcome.first().waitFor({ state: "hidden" });
      });
      const ask = (thread: string, text: string) =>
        agent("post", {
          room_id: site,
          thread,
          text: `❓ Seu Claude pergunta · **Texto**\n${text}`,
          choices: ["Sim", "Não"],
          model: "Claude",
        });
      await t.step("an agent asks", async () => {
        t.as("ana");
        await ask(threads.search, "Publico agora?");
        await see(t, shortcut).waitFor();
      });
      await t.step("another question", async () => {
        const before = await see(t, shortcut).getAttribute(
          "data-inbox-shortcut",
        );
        t.as("ana");
        await ask(threads.footer, "Uso duas colunas?");
        await t.page
          .locator(`${shortcut}:not([data-inbox-shortcut="${before}"]):visible`)
          .waitFor();
      });
      await t.step("open the Inbox", async () => {
        await see(t, shortcut).click();
        await t.page.locator(`${shortcut}:visible`).waitFor({
          state: "hidden",
        });
      });
    },
  }),
];

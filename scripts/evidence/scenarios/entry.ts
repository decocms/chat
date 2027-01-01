// How a person comes in and leaves: signing in when it fails, the first visit, signing out.
import type { Driver } from "../driver";
import { ORIGIN } from "../server";
import { scenario, see } from "./tools";

const button = (t: Driver, name: RegExp) =>
  t.page.getByRole("button", { name }).first();
/** Bruno opens the shop's room to the company, so a new person has a room to come in. The first request of a person
 *  also makes their Inbox, a moment later: it is made before the page here. */
async function beforeEva(t: Driver) {
  await t.as("bruno").http(`/api/books/${t.world.shop}/org`, { open: true });
  await t.as("eva").http("/api/me");
  await Bun.sleep(2000);
}

/** web/features/agents/model.ts CONNECT_POLL. */
const CONNECT_POLL_MS = 4000;
/** Studio is the outside account service. This address answers nobody, as Studio when it is down. */
const NO_STUDIO = { STUDIO_ORIGIN: "http://127.0.0.1:9" };

/** Waits for the page after a sign-out. The server closes the sockets first, so the app can ask `/api/me`, get 401 and
 *  leave for /login before its own way out (/login?out=1). Which one is first depends on the time: the question waits
 *  here (docs/evidence.md, "Not covered"). */
async function signedOut(t: Driver, press: () => Promise<unknown>) {
  const late = "**/api/me",
    leaving = /\/auth\/logout/;
  // The app leaves when this answers.
  await t.page.route(leaving, async (route) => {
    await t.keep();
    await route.continue();
  });
  await t.page.route(late, () => undefined);
  await press();
  await t.page.waitForURL(/\/login\?out=1/);
  await t.page.unroute(late);
  await t.page.unroute(leaving);
}

export default [
  scenario({
    name: "sign-in errors",
    covers: ["features/auth"],
    signedIn: false,
    variables: NO_STUDIO,
    async run(t) {
      await t.open("/login?error=studio&step=denied&next=/", "access denied");
      await t.step("its details", () =>
        t.press(see(t, "[data-login-error] button[aria-expanded]")),
      );
      await t.step("close the details", () =>
        t.press(see(t, "[data-login-error] button[aria-expanded]")),
      );
      await t.step("try again, and Studio is down", async () => {
        await t.press(see(t, "[data-login-error] a"));
        await t.page.waitForURL(/step=client/);
        await see(t, "[data-login-error]").waitFor();
      });
      for (const step of ["state", "token", "unverified"])
        await t.open(
          `/login?error=studio&step=${step}&next=/`,
          `the step "${step}" failed`,
        );
      await t.step("the page does not get its data", async () => {
        await t.page.route("**/auth/context*", (route) => route.abort());
        await t.page.goto(`${ORIGIN}/login?out=1&next=/`);
        await see(t, "[data-login-error]").waitFor();
      });
      await t.step("try again", async () => {
        await t.page.unroute("**/auth/context*");
        await t.press(see(t, "[data-login-error] button"));
        await see(t, "[data-login-error]").waitFor({ state: "hidden" });
      });
    },
  }),
  scenario({
    name: "first visit",
    who: "eva",
    covers: ["features/welcome", "features/application"],
    async run(t) {
      await beforeEva(t);
      await t.open("/", "the welcome");
      await t.step("choose an AI", async () => {
        await t.press(see(t, "[data-welcome-agent=claude]"));
        await see(t, "[data-prompt-copy]").waitFor();
        // The conversation scrolls to it. A tap on a button that moves does nothing.
        await t.page.waitForTimeout(1500);
      });
      await t.step("copy the prompt", async () => {
        await t.press(see(t, "[data-prompt-copy]"));
        await button(t, /^(Copiado|Copied)$/).waitFor();
      });
      await t.step("connect later", async () => {
        await t.press(see(t, "[data-welcome-later]"));
        await see(t, "[data-welcome-org]").waitFor();
      });
      await t.step("join a room of the company", () =>
        t.press(see(t, "[data-welcome-org-list] button")),
      );
      await t.step("give the idea of a room", async () => {
        const idea = see(t, "[data-welcome] form input");
        await idea.scrollIntoViewIfNeeded();
        await idea.fill("Lançar o site novo");
      });
      await t.step("make the room", async () => {
        await t.press(see(t, "[data-welcome] form button[type=submit]"));
        await see(t, "[data-welcome-landing]").waitFor();
      });
      await t.step("go to the room", async () => {
        await t.press(see(t, "[data-welcome-go]"));
        await see(t, "[data-welcome-landing]").waitFor({ state: "hidden" });
      });
      await t.open("/", "the next visit");
    },
  }),
  scenario({
    name: "first visit: no AI",
    who: "eva",
    covers: ["features/welcome"],
    async run(t) {
      await beforeEva(t);
      await t.open("/", "the welcome");
      await t.step("connect later", async () => {
        await t.press(see(t, "[data-welcome-skip]"));
        await see(t, "[data-welcome-org]").waitFor();
      });
      await t.step("join a room and open it", async () => {
        await t.press(see(t, "[data-welcome-org-list] button"));
        await button(t, /^(Abrir|Open)$/).waitFor();
        // Else the line of unread messages shows or not, as two dialogs cover the room.
        await t.as("eva").http(`/api/books/${t.world.shop}/read`, {});
        await t.press(button(t, /^(Abrir|Open)$/));
        await see(t, "[data-welcome-landing]").waitFor();
      });
      // The room's own welcome is on top of it.
      await t.step("skip the tour of the room", () =>
        t.press(button(t, /^(Pular|Skip)$/)),
      );
      await t.step("close the welcome", () =>
        t.press(see(t, "[data-welcome-go]")),
      );
    },
  }),
  scenario({
    name: "first steps",
    who: "eva",
    covers: ["features/onboarding"],
    async run(t) {
      await beforeEva(t);
      // A person with no agent: the page asks for one again every few seconds, and a line comes and goes each time. That
      // timer does not start here (docs/evidence.md, "Not covered").
      await t.page.addInitScript((poll) => {
        const real = window.setTimeout;
        window.setTimeout = ((run: TimerHandler, ms?: number, ...rest: []) =>
          ms === poll ? 0 : real(run, ms, ...rest)) as typeof setTimeout;
      }, CONNECT_POLL_MS);
      await t.open("/?preview=welcome-off", "the name and the handle");
      const handle = see(t, "#onboarding-handle");
      // A saved name makes the page behind read its lists again, with a line that moves them while it reads.
      const settled = async () => {
        const reading = t.page.getByText(/^(Atualizando…|Updating…)$/);
        for (let quiet = 0, left = 80; quiet < 12 && left; left--) {
          await t.page.waitForTimeout(250);
          quiet = (await reading.count()) ? 0 : quiet + 1;
        }
      };
      await t.step("a name", async () => {
        await see(t, "#onboarding-name").fill("Eva Melo");
        await settled();
      });
      await t.step("a handle with a space", async () => {
        await handle.fill("eva melo!");
        await settled();
      });
      await t.step("a handle that Bruno has", async () => {
        await handle.fill("bruno-reis");
        await t.press(button(t, /^(Continuar|Continue)$/));
        await settled();
      });
      await t.step("a free handle", async () => {
        await handle.fill("eva-melo");
        await t.press(button(t, /^(Continuar|Continue)$/));
        await see(t, "[data-onboarding-step=rooms]").waitFor();
        await settled();
      });
      await t.step(
        "join a room of the company",
        async () => {
          await t.press(see(t, "[data-onboarding-rooms] button"));
          await see(t, "[data-onboarding-joined]").waitFor();
          await settled();
          // The Inbox behind comes up with the room.
          await t.page.waitForTimeout(2000);
        },
        {
          // The edges of its round shapes change by a few pixels when the room comes up behind.
          mask: [t.page.locator("[data-onboarding] div:has(> img)")],
        },
      );
      await t.step("the tour", async () => {
        await t.press(button(t, /^(Continuar|Concluir|Continue|Finish|Done)$/));
        await see(t, "[data-tour-card]").waitFor();
      });
      await t.step("the next stop", () =>
        t.press(
          t.page.locator("[data-tour-card]:visible").getByRole("button").last(),
        ),
      );
      await t.step("leave the tour", () => t.page.keyboard.press("Escape"));
    },
  }),
  scenario({
    name: "sign out",
    covers: ["features/account", "features/auth"],
    signedIn: true,
    variables: NO_STUDIO,
    async run(t) {
      const out = /^(Sair|Sign out)$/;
      await t.open("/settings");
      await t.step("sign out everywhere", () =>
        t.press(button(t, /^(Sair de tudo|Sign out everywhere)$/)),
      );
      await t.step("no", () => t.press(button(t, /^(Cancelar|Cancel)$/)));
      await t.step(
        "sign out here, and the server does not answer",
        async () => {
          await t.page.route("**/auth/logout", (route) => route.abort());
          await t.press(button(t, out));
        },
      );
      await t.step("sign out here", async () => {
        await t.page.unroute("**/auth/logout");
        await t.page.goto(`${ORIGIN}/settings`);
        await button(t, out).waitFor();
        await signedOut(t, () => t.press(button(t, out)));
      });
      await t.step("nobody is signed in now", async () => {
        await t.page.goto(`${ORIGIN}/settings`);
        await t.page.waitForURL(/step=client/);
      });
    },
  }),
  scenario({
    name: "sign out everywhere",
    covers: ["features/account", "features/auth"],
    signedIn: true,
    variables: NO_STUDIO,
    async run(t) {
      const context = t.page.context(),
        other = (await context.cookies()).filter(
          ({ name }) => name === "vb_session",
        );
      await t.open("/settings");
      await t.step("sign out everywhere", async () => {
        await t.press(button(t, /^(Sair de tudo|Sign out everywhere)$/));
        await signedOut(t, () =>
          t.press(
            t.page
              .locator("[role=alertdialog]:visible, [role=dialog]:visible")
              .getByRole("button", { name: /^(Sair|Sign out)$/ }),
          ),
        );
      });
      await t.step("another device is out too", async () => {
        await context.addCookies(other);
        await t.page.goto(`${ORIGIN}/settings`);
        await t.page.waitForURL(/step=client/);
      });
    },
  }),
];

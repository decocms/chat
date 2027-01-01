// What goes to many people, and what another person starts: broadcasts and an incoming call.
import type { Driver } from "../driver";
import { PEOPLE } from "../people";
import { arrives, field, message, scenario, see } from "./tools";

/** The server sends a broadcast, its reminder and the end of a ring from an alarm. */
const ALARMS = { EVIDENCE_ALARMS: "on" };
type Sent = {
  broadcast: { tracker: { book_id: string; thread: string } | null };
  recipients: {
    email: string;
    book_id: string | null;
    thread: string | null;
  }[];
};
/** A broadcast that `who` sent, when each person has it. */
async function delivered(t: Driver, who: "ana" | "bruno", id: string) {
  for (let left = 40; left; left--) {
    const sent = await t.as(who).http<Sent>(`/api/broadcasts/${id}`);
    if (sent.broadcast.tracker && sent.recipients.every((one) => one.thread))
      return sent;
    await Bun.sleep(250);
  }
  throw new Error("The broadcast did not reach each person");
}
const send = async (t: Driver, who: "ana" | "bruno", people: string[]) => {
  const { id } = await t.as(who).http<{ id: string }>("/api/broadcasts", {
    client_id: crypto.randomUUID(),
    title: "Ligar a verificação em duas etapas",
    body: "Abra a sua conta e ligue hoje. Leva um minuto.",
    mode: "done",
    due: "2030-01-18",
    audience: { people },
  });
  return delivered(t, who, id);
};
const TEAM = [PEOPLE.bruno, PEOPLE.clara];

export default [
  scenario({
    name: "broadcast: write",
    variables: ALARMS,
    covers: ["features/broadcasts", "features/app-navigation"],
    async run(t) {
      await t.open(t.phone ? "/" : `/b/${t.world.site}`);
      await t.step("a new broadcast", async () => {
        if (t.phone) {
          await t.press(see(t, "[data-home-new]"));
          await t.press(see(t, "[data-new-broadcast]"));
        } else {
          await see(
            t,
            `[data-view="room-navigation"] [data-room-id="${t.world.site}"]`,
          ).click({ button: "right" });
          await t.press(see(t, "[data-room-menu-broadcast]"));
        }
        await see(t, "[data-broadcast-composer=audience]").waitFor();
      });
      await t.step("look for a person", async () => {
        await see(t, "#broadcast-to").fill("Bru");
        await see(t, `[data-broadcast-add-person="${PEOPLE.bruno}"]`).waitFor();
      });
      await t.step("add the person", async () => {
        await t.press(see(t, `[data-broadcast-add-person="${PEOPLE.bruno}"]`));
        await see(t, `[data-broadcast-recipient="${PEOPLE.bruno}"]`).waitFor();
      });
      await t.step("add a room", async () => {
        const site = `[data-broadcast-add-room="${t.world.site}"]`;
        // From the room's menu, the room is in already.
        if (t.phone) {
          await see(t, "#broadcast-to").fill("Site");
          await t.press(see(t, site));
        }
        await see(t, `[data-broadcast-recipient="${PEOPLE.clara}"]`).waitFor();
      });
      await t.step("take a person out", async () => {
        await t.press(see(t, `[data-broadcast-exclude="${PEOPLE.clara}"]`));
        await see(t, `[data-broadcast-restore="${PEOPLE.clara}"]`).waitFor();
      });
      await t.step("bring the person back", async () => {
        await t.press(see(t, `[data-broadcast-restore="${PEOPLE.clara}"]`));
        await see(t, `[data-broadcast-recipient="${PEOPLE.clara}"]`).waitFor();
      });
      await t.step("go to the text", () =>
        t.press(see(t, "[data-broadcast-next]")),
      );
      await t.step("write", async () => {
        await see(t, "#broadcast-title").fill("Revisar o rodapé");
        await see(t, "#broadcast-body").fill("Leiam o texto novo até sexta.");
      });
      await t.step("people only confirm", () =>
        t.press(see(t, "[data-broadcast-mode] button:last-of-type")),
      );
      await t.step("the calendar", () =>
        t.press(see(t, "[data-broadcast-due]")),
      );
      await t.step("a day", () =>
        t.press(
          t.page
            .locator("[role=gridcell] :is(button, [role=button]):visible")
            .filter({ hasText: /^18$/ })
            .first(),
        ),
      );
      await t.step("send, and undo", async () => {
        await t.press(see(t, "[data-broadcast-send]"));
        await see(t, "[data-broadcast-undo]").waitFor();
        await t.press(see(t, "[data-broadcast-undo] + button"));
        await see(t, "[data-broadcast-send]").waitFor();
      });
      await t.step("send", async () => {
        await t.press(see(t, "[data-broadcast-send]"));
        await see(t, "[data-broadcast-track]").waitFor({ timeout: 20_000 });
        // The alarm sends it, and the counts follow. The page asks one time for the versions of the new thread's doc,
        // sometimes before there is one: so the step records the thread as it is when it opens again.
        await t.page.waitForTimeout(3000);
        await t.page.reload();
        await see(t, "[data-broadcast-track]").waitFor();
      });
    },
  }),
  scenario({
    name: "broadcast: follow",
    variables: ALARMS,
    covers: ["features/broadcasts"],
    async run(t) {
      const { broadcast, recipients } = await send(t, "ana", TEAM);
      const his = recipients.find(({ email }) => email === PEOPLE.bruno)!;
      const { book_id: room, thread } = broadcast.tracker!;
      // Before the page, and read: with a live or unread answer the thread's row comes, goes and comes again in the
      // list, and the number in the title with it.
      await t
        .as("bruno")
        .say(his.book_id!, "Já liguei a minha.", { thread: his.thread! });
      await Bun.sleep(2000);
      await t.as("ana").http(`/api/books/${his.book_id}/read`, {});
      // The thread's row and the conversation's have the same time, so either can be first: this makes one newer.
      await t.as("ana").say(his.book_id!, "Valeu, Bruno!");
      await Bun.sleep(1000);
      await t.open(`/b/${room}?t=${thread}`);
      const filter = (name: string) =>
        t.press(see(t, `[data-broadcast-filter=${name}]`));
      await t.step("all the people", async () => {
        await t.press(see(t, "[data-broadcast-all]"));
        await see(t, "[data-broadcast-people]").waitFor();
      });
      await t.step("who answered", () => filter("replied"));
      await t.step("who is done", () => filter("done"));
      await t.step("who is not done", () => filter("pending"));
      await t.step("Clara does not need to", async () => {
        await t.press(see(t, `[data-broadcast-dismiss="${PEOPLE.clara}"]`));
        await see(t, "[data-broadcast-dismissed]").waitFor();
      });
      await t.step("undo", async () => {
        await t.press(see(t, "[data-broadcast-dismiss-undo]"));
        await see(t, "[data-broadcast-dismissed]").waitFor({
          state: "hidden",
        });
      });
      await t.step("remind them", async () => {
        await t.press(see(t, "[data-broadcast-panel] [data-broadcast-nudge]"));
        await see(t, "[data-broadcast-nudge-next]").waitFor();
        // The alarm writes the reminders, and then the conversation is newer than its thread again.
        await t.page.waitForTimeout(3000);
        await t.as("ana").say(his.book_id!, "Me chama se precisar.");
        await t.page.waitForTimeout(1500);
      });
      await t.step("close the list", () => t.page.keyboard.press("Escape"));
      await t.step("end the broadcast", async () => {
        await t.press(see(t, "[data-broadcast-close]"));
        await see(t, "[role=alertdialog], [role=dialog]").waitFor();
      });
      await t.step("yes", async () => {
        await t.press(
          t.page
            .locator("[role=alertdialog]:visible, [role=dialog]:visible")
            .getByRole("button", { name: /^(Encerrar|Close|End)/ })
            .last(),
        );
        await see(t, "[data-broadcast-closed]").waitFor();
      });
    },
  }),
  scenario({
    name: "broadcast: its card in the conversation",
    variables: ALARMS,
    covers: ["features/room-sidebar", "features/broadcasts"],
    async run(t) {
      const { recipients } = await send(t, "bruno", [PEOPLE.ana]);
      const { book_id, thread } = recipients[0]!;
      const card = `[data-thread-card="${thread}"]`;
      await t.open(`/b/${book_id}`);
      await t.step("the card", () => see(t, card).waitFor());
      await t.step("it is done", async () => {
        await t.press(see(t, `[data-thread-card-done="${thread}"]`));
        await see(t, `${card}[data-thread-card-state=done]`).waitFor();
      });
    },
  }),
  scenario({
    name: "broadcast: receive",
    variables: ALARMS,
    covers: ["features/broadcasts", "features/waits"],
    async run(t) {
      const { recipients } = await send(t, "bruno", [PEOPLE.ana]);
      const mine = recipients[0]!;
      await t.open("/", "home, with a broadcast");
      await t.open(`/b/${mine.book_id}?t=${mine.thread}`, "the broadcast");
      await t.step("answer", async () => {
        await field(t).fill("Ligo depois do almoço.");
        await t.press(see(t, "[data-composer-send]"));
        await arrives(t, "Ligo depois do almoço.");
      });
      await t.step("it is done", async () => {
        await t.press(see(t, "[data-broadcast-done-button]"));
        await see(t, "[data-broadcast-done]").waitFor();
        // The conversation's row shows the changed message for a moment.
        await t.page.waitForTimeout(3000);
      });
    },
  }),
  scenario({
    name: "incoming call",
    // Any id: the call service is a stand-in (scripts/evidence/outside.ts).
    variables: {
      REALTIME_SFU_APP_ID: "evidence",
      REALTIME_SFU_APP_SECRET: "evidence",
    },
    covers: ["features/call"],
    async run(t) {
      const dm = `/api/books/${t.world.dm}/call`;
      const rings = async () => {
        const { session } = await t
          .as("bruno")
          .http<{ session: string }>(`${dm}/join`, {});
        await see(t, "[data-incoming-call]").waitFor();
        return () => t.as("bruno").http(`${dm}/leave`, { session });
      };
      let hangUp = async (): Promise<unknown> => undefined;
      await t.open(`/b/${t.world.site}`);
      await t.step("Bruno calls", async () => {
        hangUp = await rings();
      });
      await t.step("refuse", async () => {
        await t.press(see(t, "[data-ring-decline]"));
        await see(t, "[data-incoming-call]").waitFor({ state: "hidden" });
      });
      await t.step("Bruno hangs up", () => hangUp());
      await t.step("Bruno calls again, and hangs up", async () => {
        hangUp = await rings();
        await hangUp();
        await see(t, "[data-incoming-call]").waitFor({ state: "hidden" });
      });
      await t.open(`/b/${t.world.dm}`, "the calls in the conversation");
      await message(t, "Combinado.").waitFor();
    },
  }),
];

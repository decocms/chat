// The gallery of each build (web/dev): the design system's stories, and the fixtures of the parts that a local Worker
// cannot show, such as a call. No Worker runs here.
import type { Driver, Scenario } from "../driver";
import { scenario, see } from "./tools";

export type Stories = Record<string, string[]>;

const fixtures: Record<string, { query: string; covers: string[] }> = {
  "call with three people": {
    query: "probe=call&n=3&speaking=2",
    covers: ["features/call"],
  },
  "call alone": { query: "probe=call&n=1", covers: ["features/call"] },
  "agents at the foot": {
    query: "probe=agent-foot",
    covers: ["features/agents"],
  },
  "system lines": { query: "probe=system-lines", covers: ["features/chat"] },
  "ends of rows": { query: "probe=row-end", covers: ["features/room-sidebar"] },
  "a task in progress": {
    query: "probe=task-doing",
    covers: ["features/tasks"],
  },
  "resume an agent": { query: "probe=resume", covers: ["features/agents"] },
  "inbox pages": {
    query: "probe=inbox-pages",
    covers: ["features/application"],
  },
  triage: { query: "probe=triage", covers: ["features/smart-inbox"] },
  "choices in a run": {
    query: "probe=choices-run",
    covers: ["features/chat-interactive"],
  },
  "voice bar": { query: "probe=voice", covers: ["features/voice"] },
  "update row": {
    query: "probe=update-row",
    covers: ["features/user-center"],
  },
  "composer slot": {
    query: "probe=composer-slot",
    covers: ["features/composer"],
  },
  "room layout": {
    query: "probe=room-layout",
    covers: ["features/room-layout"],
  },
  gallery: { query: "", covers: ["lib/studio", "lib/components"] },
};

export function libraryScenarios(stories: Stories): Scenario[] {
  const story = (t: Driver, id: string) =>
    t.open(
      `/dev/design-system.html?id=${id}&theme=${t.dark ? "dark" : "light"}`,
      id.split("--")[1],
    );
  return [
    scenario({
      name: "date and time field",
      gallery: true,
      covers: ["lib/studio"],
      async run(t) {
        await story(t, "molecules-datetimeinput--absolute-date");
        await t.step("open the calendar", () =>
          t.press(t.page.locator("#story-root button:visible").last()),
        );
        const day = (n: number) =>
          t.page
            .locator("[data-bits-day]:not([data-outside-month]):visible")
            .nth(n);
        await t.step("pick a day", () => t.press(day(11)));
        await t.step("open it again", async () => {
          if (!(await day(0).count()))
            await t.press(t.page.locator("#story-root button:visible").last());
        });
        await t.step("the arrow keys", async () => {
          await t.page.keyboard.press("ArrowRight");
          await t.page.keyboard.press("ArrowDown");
        });
        await t.step("change the time", async () => {
          await see(t, "[data-bits-floating-content-wrapper] input").fill(
            "18:20",
          );
        });
        await t.step("Escape closes it", () => t.page.keyboard.press("Escape"));
        await t.step("type a relative time", async () => {
          await see(t, "#story-root input").fill("now-7d");
          await t.page.keyboard.press("Tab");
        });
      },
    }),
    scenario({
      name: "gallery fixtures",
      gallery: true,
      covers: [...new Set(Object.values(fixtures).flatMap((f) => f.covers))],
      async run(t) {
        for (const [name, { query }] of Object.entries(fixtures))
          await t.open(
            `/dev/gallery.html?${query}&theme=${t.dark ? "dark" : "light"}${t.phone ? "&phone=1" : ""}`,
            name,
          );
      },
    }),
    ...Object.entries(stories).map(([component, names]) =>
      scenario({
        name: `story ${component}`,
        gallery: true,
        // The other two profiles would only repeat the same drawing.
        profiles: ["desktop-light", "phone-dark"],
        covers: ["lib/studio"],
        async run(t) {
          for (const name of names) await story(t, `${component}--${name}`);
        },
      }),
    ),
  ];
}

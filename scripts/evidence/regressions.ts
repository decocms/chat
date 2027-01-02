// Regressions put into the head build on purpose, one at a time: the run must catch each one (docs/evidence.md,
// "Proof that it can fail"). Each has the kind of mistake that a large rewrite makes.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

type Edit = { file: string; from: string; to: string };
type Seed = { what: string } & (Edit | { edits: Edit[] });
/** In the built app: true in this scenario only (driver.ts preparePage), so one run proves many scenarios apart. */
const during = (...names: string[]) =>
  `${JSON.stringify(names)}.includes(Reflect.get(window, "__evidence")?.scenario)`;

export const regressions: Record<string, Seed> = {
  shift: {
    what: "A poll's title is 2 px lower",
    file: "web/features/chat-interactive/PollView.svelte",
    from: '<header class="flex items-baseline justify-between gap-3">',
    to: '<header class="flex items-baseline justify-between gap-3 pt-0.5">',
  },
  label: {
    what: "The composer's Emoji button has no name",
    file: "web/features/composer/ChatField.svelte",
    from: 'label={t("Emoji")}',
    to: 'label=""',
  },
  focus: {
    what: "The search dialog does not give the focus back when it closes",
    file: "web/features/app-navigation/SearchPalette.svelte",
    from: "        target.focus();\n      }\n    }}\n    class=",
    to: "      }\n    }}\n    class=",
  },
  handler: {
    what: "A click on a poll's option does nothing",
    file: "web/features/chat-interactive/PollView.svelte",
    from: "onclick={(event) => vote(row.index, event)}",
    to: "onclick={(event) => void event}",
  },
  constant: {
    what: "A poll's number of votes stays as it was when the message appeared",
    file: "web/features/chat-interactive/PollView.svelte",
    from: "const votes = $derived(view.rows.reduce((sum, row) => sum + row.count, 0));",
    to: "const votes = untrack(() => view.rows.reduce((sum, row) => sum + row.count, 0));",
  },
  slow: {
    what: "Each key typed in the composer takes 40 ms more",
    file: "web/features/composer/ChatField.svelte",
    from: "          speech.cancel();\n          const node = event.currentTarget,",
    to: "          speech.cancel();\n          for (const end = performance.now() + 40; performance.now() < end; );\n          const node = event.currentTarget,",
  },
};

const VIEWPORT = "web/features/chat-viewport/controller.ts",
  LEAVE = "scroll: leave the room";
/** Each scroll scenario (scenarios/scroll.ts) has one of these faults. Each of them must be red, by its positions. */
regressions.scroll = {
  what: "Six faults in the scroll of the chat, each in its own scenarios",
  edits: [
    {
      // Older messages take the place of the ones that the person reads.
      file: VIEWPORT,
      from: "before.top + ownedSurface.metrics().height - before.height,",
      to: `before.top + (${during("scroll: older messages")} ? 0 : ownedSurface.metrics().height - before.height),`,
    },
    {
      // The ↓ button says one message too many.
      file: "web/features/chat/timeline/LatestButton.svelte",
      from: "count={below?.current.count ?? 0}",
      to: `count={(below?.current.count ?? 0) + Number(${during("scroll: new messages")})}`,
    },
    {
      // The chat does not follow its end when something in it grows late.
      file: "web/features/chat-viewport/surface.ts",
      from: "if (active && element.isConnected) growth();",
      to: `if (active && element.isConnected && !${during("scroll: late pictures")}) growth();`,
    },
    {
      // The unread line is one row too low.
      file: "web/features/chat/Chat.svelte",
      from: "unread={i === view.rows.unreadAt ? props.unread : null}",
      to: `unread={i - Number(${during("scroll: unread line", "scroll: unread line, part of the copy", "scroll: unread line, late copy")}) === view.rows.unreadAt ? props.unread : null}`,
    },
    {
      // The chat does not follow its end when its own size changes.
      file: VIEWPORT,
      from: "if (owns(ticket) && surface === next) bottom();",
      to: `if (owns(ticket) && surface === next && !${during("scroll: phone keyboard", "scroll: phone keyboard, bottom bar", "scroll: side panel")}) bottom();`,
    },
    {
      // After a visit to another room, a room does not open at its end. Two edits: this one sees the other room.
      file: VIEWPORT,
      from: "          count = size();\n          pin();",
      to: `          count = size();\n          if (${during(LEAVE)} && next.id !== (Reflect.get(window, "__first") ?? (Reflect.set(window, "__first", next.id), next.id))) Reflect.set(window, "__away", true);\n          pin();`,
    },
    {
      file: VIEWPORT,
      from: "    surface.top(surface.metrics().height);",
      to: `    if (!(${during(LEAVE)} && Reflect.get(window, "__away"))) surface.top(surface.metrics().height);`,
    },
  ],
};

/** The reader above the end moves 40 px at each of these. Apart from `scroll`, whose faults would hide it. */
regressions.reader = {
  what: "The place where a person reads moves when a message comes below, an older page comes or a picture comes above",
  edits: [
    {
      // The server's page of older messages came: the next render moves the reader.
      file: VIEWPORT,
      from: "      if (!event.more) done.add(event.thread);",
      to: `      if (${during("scroll: older messages")}) Reflect.set(window, "__moves", true);
      if (!event.more) done.add(event.thread);`,
    },
    {
      file: VIEWPORT,
      from: "      if (glideNext) glide(ownedSurface);",
      to: `      if (${during("scroll: older messages", "scroll: new messages", "scroll: side panel")}) {
        const last = messages().at(-1)?.id ?? 0,
          was = Reflect.get(window, "__last") ?? last,
          moves = Reflect.get(window, "__moves") || last > was;
        Reflect.set(window, "__last", last);
        Reflect.set(window, "__moves", false);
        if (moves && !pinned) ownedSurface.top(ownedSurface.metrics().top + 40);
      }
      if (glideNext) glide(ownedSurface);`,
    },
    {
      // The browser keeps the reader's place when something above grows (scroll anchoring). Here it does not.
      file: "web/features/chat-viewport/surface.ts",
      from: "export function createChatSurface(element: HTMLElement): ChatSurface {",
      to: `export function createChatSurface(element: HTMLElement): ChatSurface {
  if (${during("scroll: late pictures")}) element.style.setProperty("overflow-anchor", "none");`,
    },
  ],
};

export async function applySeed(checkout: string, name: string) {
  const seed = regressions[name];
  if (!seed)
    throw new Error(
      `No regression "${name}": ${Object.keys(regressions).join(", ")}`,
    );
  for (const { file, from, to } of "edits" in seed ? seed.edits : [seed]) {
    const path = join(checkout, file),
      source = await readFile(path, "utf8");
    if (source.split(from).length !== 2)
      throw new Error(`${name}: ${file} changed; update the regression`);
    await writeFile(
      path,
      source.replace(from, () => to),
    );
  }
  return { name, what: seed.what };
}

// Regressions put into the head build on purpose, one at a time: the run must catch each one (docs/evidence.md,
// "Proof that it can fail"). Each has the kind of mistake that a large rewrite makes.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

type Seed = { what: string; file: string; from: string; to: string };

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

export async function applySeed(checkout: string, name: string) {
  const seed = regressions[name];
  if (!seed)
    throw new Error(
      `No regression "${name}": ${Object.keys(regressions).join(", ")}`,
    );
  const path = join(checkout, seed.file),
    source = await readFile(path, "utf8");
  if (source.split(seed.from).length !== 2)
    throw new Error(`${name}: ${seed.file} changed; update the regression`);
  await writeFile(
    path,
    source.replace(seed.from, () => seed.to),
  );
  return { name, what: seed.what };
}

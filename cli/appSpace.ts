// The runner's agents in the Herdr desktop app (herdr-app, https://herdr.dev). herdr-core stays the owner of each
// terminal; the app only shows it. A core terminal with the label `herdr.space=<id>` shows in that space of the app (a
// new tab), and an id the app does not know becomes a new space (herdr-app --skill). So, when the app is open, the
// runner gives each of its terminals with no space the label of its room's space: a space named after the room, else
// the space that already holds the room's folder, else a new one (then named after the room). A terminal that already
// has a space (placed before, or moved by the person) is left where it is. Without the app nothing changes.

/** One space of the app's window (`herdr-app ls`), on this machine. */
export type AppSpace = {
  id: string;
  name: string;
  folder: string;
  panes?: { id: string; address: string; name: string }[];
};

const HOOK_REVIEW = { pt: "Revisar hooks do Codex", en: "Review Codex hooks" };
const SEPARATOR = " · ";

/** Keep the pane's name after the notice so it can be restored when review ends. */
export function hookReviewPaneName(name: string, language: keyof typeof HOOK_REVIEW, reviewing: boolean): string {
  const previous = Object.values(HOOK_REVIEW).find((label) => name === label || name.startsWith(label + SEPARATOR));
  const original = previous ? name.slice(previous.length + SEPARATOR.length) : name;
  if (!reviewing) return original;
  return original ? HOOK_REVIEW[language] + SEPARATOR + original : HOOK_REVIEW[language];
}

export type Placement =
  /** Nothing to do: it already has a space. */
  | { do: "none"; why: string }
  /** Label the terminal `herdr.space=<space>`. `create`: a new space, to rename to `name` once the app shows it. */
  | { do: "place"; space: string; name: string; create: boolean; why: string };

/** The name of a room's space: its title, cut as the old app mode did. */
export const spaceName = (title: string) => title.trim().slice(0, 40) || "deco.chat";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Where to show one terminal of the runner. `current`: its herdr.space label. `folder`: its room's folder (as the
 *  app writes folders: real paths). `newId`: an id for a new space. */
export function placement(title: string, folder: string, current: string | null | undefined, spaces: AppSpace[], newId: () => string): Placement {
  if (current) return { do: "none", why: "it already has a space" };
  const name = spaceName(title);
  const byName = spaces.find((s) => same(s.name, name) || same(s.name, title));
  if (byName) return { do: "place", space: byName.id, name: byName.name, create: false, why: "the space with the room's name" };
  const byFolder = spaces.find((s) => s.folder === folder);
  if (byFolder) return { do: "place", space: byFolder.id, name: byFolder.name, create: false, why: "the space that holds the room's folder" };
  return { do: "place", space: newId(), name, create: true, why: "no space for the room yet, a new one" };
}

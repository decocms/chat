// The guide as a virtual room (shared/guide.ts): docs/guide.md is bundled with the app, so every release brings its
// guide with it. No Book, no socket: the chapters are the room's "epics" and the page reads them in place.
import md from "../../../docs/guide.md?raw";
import { parseGuide } from "../../../shared/guide";
import type { Room } from "../../../shared/room";

export const GUIDE = parseGuide(md);

/** The open chapter from the URL's `#<slug>`; anything else is the home. */
export const guideChapter = (href: string) => {
  const slug = new URL(href).hash.slice(1);
  return GUIDE.chapters.find((c) => c.slug === slug) ?? null;
};

/** The room the Markdown renderer reads (mentions, files): an empty one with only you, so nothing resolves. */
export const guideRoom = (me: string): Room => ({
  id: "guide",
  me,
  book: { title: "deco.chat docs", owner: me },
  messages: [],
  epics: [],
  members: [me],
  online: [],
  suggestions: [],
  typing: {},
});

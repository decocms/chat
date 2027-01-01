import type { ApplicationLanguage } from "../../application/copy";
import { welcomeText } from "../copy";
import { welcomeLanding, type Landing } from "../landing";

/** Skipped, in a room you made: a short start for its doc, once. */
export async function startDoc(
  landing: Landing,
  lang: ApplicationLanguage,
  /** Your first name. */
  name: string,
  writeDoc: (text: string) => Promise<boolean>,
) {
  const { room, title, idea } = landing;
  if (landing.agent || !landing.made || landing.doc) return;
  const text = welcomeText(lang, "docTemplate", { room: title, idea, name });
  if (await writeDoc(text))
    welcomeLanding.update((l) =>
      l && l.room === room ? { ...l, doc: true } : l,
    );
}

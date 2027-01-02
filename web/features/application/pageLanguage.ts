import {
  resolveApplicationLanguage,
  setEnglish,
  type ApplicationLanguage,
} from "./copy";

/** The language of this page, for all of its life. web/main.ts asks one time and passes it on: a switch in another tab
 *  changes the cookie at once, and this page must not mix the two. */
export const pageLanguage = (
  doc: Pick<Document, "cookie">,
  navigatorLanguage: string,
): ApplicationLanguage =>
  resolveApplicationLanguage(doc.cookie, navigatorLanguage);

/** The language of a sign-in page: the server already said it in the HTML. */
export const signInLanguage = (doc: {
  documentElement: Pick<HTMLElement, "lang">;
}): ApplicationLanguage =>
  doc.documentElement.lang.startsWith("en") ? "en" : "pt";

/** The English words, before the first frame of a page in English. A page in Portuguese neither loads nor waits. */
export async function loadWords(
  language: ApplicationLanguage,
  load: () => Promise<{ EN: Readonly<Record<string, string>> }> = () =>
    import("./english"),
) {
  if (language === "en") setEnglish((await load()).EN);
}

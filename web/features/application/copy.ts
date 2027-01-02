// Browser-independent application copy. The caller owns document/cookie effects.
export type ApplicationLanguage = "pt" | "en";
export type ApplicationLocale = "pt-BR" | "en-US";
export type CopyVars = Readonly<Record<string, string | number>>;
export function resolveApplicationLanguage(
  cookie: string,
  navigatorLanguage: string,
): ApplicationLanguage {
  const selected = cookie.match(/(?:^|;\s*)vb_lang=(pt|en)\b/)?.[1];
  if (selected === "pt" || selected === "en") return selected;
  return /^pt/i.test(navigatorLanguage)
    ? "pt"
    : /^en/i.test(navigatorLanguage)
      ? "en"
      : "pt";
}
export const applicationLocale = (
  language: ApplicationLanguage,
): ApplicationLocale => (language === "en" ? "en-US" : "pt-BR");
/** The English of each Portuguese text. Empty on a page in Portuguese: english.ts is large, and that page never reads it. */
let english: Readonly<Record<string, string>> = {};
/** Before the first text is made: web/main.ts gives the words of english.ts to a page in English. */
export function setEnglish(words: Readonly<Record<string, string>>) {
  english = words;
}
export function createApplicationCopy(language: ApplicationLanguage) {
  return (pt: string, vars?: CopyVars): string => {
    const translated = Object.hasOwn(english, pt) ? english[pt] : undefined;
    const text =
      language === "en" && translated !== undefined ? translated : pt;
    return vars
      ? text.replace(/\{(\w+)\}/g, (match: string, key: string) =>
          Object.hasOwn(vars, key) ? String(vars[key]) : match,
        )
      : text;
  };
}

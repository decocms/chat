export type SettingsLanguage = "pt" | "en";
/** A text of this page that only one place uses, in the reader's language. */
export const say = (lang: SettingsLanguage, pt: string, en: string) =>
  lang === "en" ? en : pt;

// pt or en, for what the server writes to a person: the vb_lang cookie (set by the landing and the app's PT · EN
// switch), else the browser's first language (en only when it starts with "en"), else pt. users.lang keeps the last
// one seen at login or in /api/me, for emails sent while the person isn't on a request (mentions, invites), and
// users.lang_set = 1 when it came from the switch (the cookie), not from the browser's language.
export type Lang = "pt" | "en";

export const reqLang = (req: Request): Lang =>
  (req.headers.get("cookie")?.match(/(?:^|;\s*)vb_lang=(pt|en)\b/)?.[1] as Lang | undefined) ??
  (req.headers.get("accept-language")?.split(",", 1)[0]?.trim().toLowerCase().startsWith("en") ? "en" : "pt");

/** The cookie alone (no browser fallback): only an explicit choice should overwrite users.lang. */
export const cookieLang = (req: Request): Lang | null => (req.headers.get("cookie")?.match(/(?:^|;\s*)vb_lang=(pt|en)\b/)?.[1] as Lang | undefined) ?? null;

export const asLang = (x: unknown): Lang => (x === "en" ? "en" : "pt");

/** The language of a text one person sends another (a broadcast's line in their DM): the recipient's language when
 *  they picked it (users.lang_set), else the sender's picked one, else pt. A users.lang that came from the browser is
 *  only a guess (many people of a Portuguese team have an English browser), so it does not count here. */
export function messageLang(
  recipient: { lang?: string | null; lang_set?: number | null },
  sender: { lang?: string | null; lang_set?: number | null },
): Lang {
  if (recipient.lang_set === 1 && recipient.lang) return asLang(recipient.lang);
  if (sender.lang_set === 1 && sender.lang) return asLang(sender.lang);
  return "pt";
}

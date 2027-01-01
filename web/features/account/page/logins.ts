import type { LoginsResult } from "../../../../shared/schemas";
import { say, type SettingsLanguage } from "./say";

/** The ways to sign in: the deco account always, another one when you used it. */
export function loginRows(result: LoginsResult, lang: SettingsLanguage) {
  const methods = [
    { method: "studio", label: say(lang, "Conta deco", "deco account") },
    { method: "email", label: say(lang, "Código por email", "Email code") },
    { method: "google", label: "Google" },
    { method: "github", label: "GitHub" },
    { method: "invite", label: say(lang, "Link de convite", "Invite link") },
  ];
  return methods
    .map(({ method, label }) => {
      const used = result.logins.find((item) => item.method === method);
      return {
        method,
        label,
        used: !!used,
        note: used
          ? `${new Date(used.last).toLocaleDateString(lang)} · ${used.n}×`
          : say(lang, "ainda não usou", "not used yet"),
      };
    })
    .filter((row) => row.used || row.method === "studio");
}

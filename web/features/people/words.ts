import { errorText } from "../snackbar/errors";
import type { Translate } from "../../lib/translate";

// The texts with a value in them that the panel and the invite dialog share.

/** Never the server's text (snackbar/errors.ts): a known issue, else the action's line. */
export function issueText(issue: string, action: string, t: Translate) {
  switch (issue) {
    case "invalid-email":
      return t("Email inválido.");
    case "already-member":
      return t("Esta pessoa já está na sala.");
    case "unconfirmed":
      return t("Não sabemos se deu certo. Confira.");
    default:
      return t(errorText(issue, action));
  }
}

export const removePersonText = (email: string, t: Translate) =>
  t("Remover {email}", { email });

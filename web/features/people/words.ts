import { errorText } from "../snackbar/errors";
import type { RoomOrgState } from "./roomOrg";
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

// ---- who may walk in ----

export const openToDomainText = (domain: string, t: Translate) =>
  t("Aberta pra @{domain}", { domain });
export const domainEntersText = (domain: string, t: Translate) =>
  t(
    "Quem tem email @{domain} entra direto pelo link. Outros pedem pra entrar e alguém da sala libera.",
    { domain },
  );
export const askToEnterText = (t: Translate) =>
  t("Quem abrir o link pede pra entrar e alguém da sala libera.");
export const openToOrgText = (org: string, t: Translate) =>
  t("Aberta para membros da {org}", { org });
export function orgEntersText(view: RoomOrgState, t: Translate) {
  if (view.orgMain)
    return t("A sala principal da organização fica sempre aberta.");
  return view.orgOpen
    ? t("Quem é da {org} entra direto pelo link.", { org: view.orgName ?? "" })
    : askToEnterText(t);
}

export const removePersonText = (email: string, t: Translate) =>
  t("Remover {email}", { email });

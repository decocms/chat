import { errorText } from "../snackbar/errors";
import type { RoomOrgState } from "./roomOrg";
import type { PersonToRemove, Translate } from "./types";
import { isInvited, type InviteOption, type PeopleRoom } from "./model";

// The people panel's and the invite dialog's texts that have a value in them.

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

// ---- the panel ----

export const openChatText = (name: string, t: Translate) =>
  t("Abrir conversa com {name}", { name });
export const moreActionsText = (name: string, t: Translate) =>
  t("Mais ações para {name}", { name });
export const removePersonText = (email: string, t: Translate) =>
  t("Remover {email}", { email });
export const refusePersonText = (email: string, t: Translate) =>
  t("Recusar {email}", { email });
export const askedText = (ago: string, t: Translate) =>
  t("pediu {ago}", { ago });
export const copiedInviteText = (name: string, t: Translate) =>
  t(
    "Copiei a mensagem com o link da sala e o setup do agent para {name}: cola no WhatsApp.",
    { name },
  );
/** The question before a person goes out of the room, or their request is refused. */
export function removalTitle(
  room: PeopleRoom,
  person: PersonToRemove | null,
  t: Translate,
) {
  const email = person?.email ?? "";
  if (person?.action === "deny")
    return t("Recusar o pedido de {email}?", { email });
  return isInvited(room, email)
    ? t("Cancelar o convite de {email}?", { email })
    : t("Remover {email} desta sala?", { email });
}

// ---- the invite dialog ----

export const inviteTitle = (room: PeopleRoom, t: Translate) =>
  t("Convidar para #{room}", { room: room.book.title });
export const pendingInvitesText = (n: number, t: Translate) =>
  t("Convites pendentes · {n}", { n });
export const cancelInviteText = (email: string, t: Translate) =>
  t("Cancelar convite de {email}", { email });
export const nobodyText = (q: string, t: Translate) =>
  t("Ninguém com “{q}”.", { q });
export const inviteByEmailText = (email: string, t: Translate) =>
  t("Convidar {email} por email", { email });
export const typeNameText = (room: PeopleRoom, t: Translate) =>
  t("Digite “{room}” para confirmar", { room: room.book.title ?? "" });
export const failuresText = (n: number, t: Translate) =>
  n === 1 ? t("Convite não enviado.") : t("{n} convites não enviados.", { n });
export const sentText = (
  sent: readonly string[],
  label: (email: string) => string,
  t: Translate,
) =>
  sent.length === 1
    ? t("Convite enviado para {name}", { name: label(sent[0]!) })
    : t("{n} convites enviados", { n: sent.length });
/** Who reads the whole history of a Sala privada once they are in. */
export const historyText = (
  people: readonly string[],
  label: (email: string) => string,
  t: Translate,
) =>
  people.length === 1
    ? t("{name} vai ler todo o histórico desta sala privada.", {
        name: label(people[0]!),
      })
    : t("{n} pessoas vão ler todo o histórico desta sala privada.", {
        n: people.length,
      });
export function selectedText(n: number, t: Translate) {
  if (n === 0) return t("Nenhuma pessoa selecionada");
  return n === 1
    ? t("1 pessoa selecionada")
    : t("{n} pessoas selecionadas", { n });
}
/** The send button's words, when no invite is on its way. */
export function sendText(
  state: {
    readonly reviewing: boolean;
    readonly failures: Readonly<Record<string, string>>;
    readonly ready: readonly string[];
  },
  t: Translate,
) {
  if (state.reviewing) return t("Confirmar convite");
  if (Object.keys(state.failures).length) return t("Tentar de novo");
  return state.ready.length > 1
    ? t("Enviar {n} convites", { n: state.ready.length })
    : t("Enviar convites");
}
/** On the right of a suggestion: why it can't be picked, or the key that picks it. */
export function suggestionText(
  option: InviteOption,
  selected: boolean,
  t: Translate,
) {
  if (option.state === "member") return t("já está na sala");
  if (option.state === "invited") return t("já convidado");
  return selected ? t("Enter") : "";
}
/** The line under the invite field: what is wrong with the emails, else what the field takes. */
export function inviteHint(
  picked: readonly { email: string; issue: string | null }[],
  friends: readonly string[],
  t: Translate,
) {
  const bad = picked.filter((person) => person.issue);
  const [first] = bad;
  if (first && bad.length === 1)
    return t("{email}: {issue}.", {
      email: first.email,
      issue: (first.issue ?? "").toLowerCase(),
    });
  if (bad.length) return t("{n} emails com problema.", { n: bad.length });
  if (picked.some((person) => !friends.includes(person.email)))
    return t(
      "Quem ainda não usa o deco.chat recebe o convite por email e cria a conta ao entrar.",
    );
  return friends.length
    ? t(
        "Sugestões: pessoas com quem você já divide salas. Cole uma lista de emails de uma vez.",
      )
    : t("Cole uma lista de emails de uma vez.");
}

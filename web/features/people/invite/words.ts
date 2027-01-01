import type { InviteOption, PeopleRoom } from "../model";
import type { ChatBridge } from "../../../app/chatTypes";

// The invite dialog's texts that have a value in them.

export const inviteTitle = (room: PeopleRoom, t: ChatBridge["t"]) =>
  t("Convidar para #{room}", { room: room.book.title });
export const pendingInvitesText = (n: number, t: ChatBridge["t"]) =>
  t("Convites pendentes · {n}", { n });
export const cancelInviteText = (email: string, t: ChatBridge["t"]) =>
  t("Cancelar convite de {email}", { email });
export const nobodyText = (q: string, t: ChatBridge["t"]) =>
  t("Ninguém com “{q}”.", { q });
export const inviteByEmailText = (email: string, t: ChatBridge["t"]) =>
  t("Convidar {email} por email", { email });
export const typeNameText = (room: PeopleRoom, t: ChatBridge["t"]) =>
  t("Digite “{room}” para confirmar", { room: room.book.title ?? "" });
export const failuresText = (n: number, t: ChatBridge["t"]) =>
  n === 1 ? t("Convite não enviado.") : t("{n} convites não enviados.", { n });
export const sentText = (
  sent: readonly string[],
  label: (email: string) => string,
  t: ChatBridge["t"],
) =>
  sent.length === 1
    ? t("Convite enviado para {name}", { name: label(sent[0]!) })
    : t("{n} convites enviados", { n: sent.length });
/** Who reads the whole history of a Sala privada once they are in. */
export const historyText = (
  people: readonly string[],
  label: (email: string) => string,
  t: ChatBridge["t"],
) =>
  people.length === 1
    ? t("{name} vai ler todo o histórico desta sala privada.", {
        name: label(people[0]!),
      })
    : t("{n} pessoas vão ler todo o histórico desta sala privada.", {
        n: people.length,
      });
export function selectedText(n: number, t: ChatBridge["t"]) {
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
  t: ChatBridge["t"],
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
  t: ChatBridge["t"],
) {
  if (option.state === "member") return t("já está na sala");
  if (option.state === "invited") return t("já convidado");
  return selected ? t("Enter") : "";
}
/** The line under the invite field: what is wrong with the emails, else what the field takes. */
export function inviteHint(
  picked: readonly { email: string; issue: string | null }[],
  friends: readonly string[],
  t: ChatBridge["t"],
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

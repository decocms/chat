import { isInvited, type PeopleRoom } from "../model";
import type { ChatBridge } from "../../../app/chatTypes";
import type { PersonToRemove } from "../model";

// The people panel's texts that have a value in them.

export const openChatText = (name: string, t: ChatBridge["t"]) =>
  t("Abrir conversa com {name}", { name });
export const moreActionsText = (name: string, t: ChatBridge["t"]) =>
  t("Mais ações para {name}", { name });
export const refusePersonText = (email: string, t: ChatBridge["t"]) =>
  t("Recusar {email}", { email });
export const askedText = (ago: string, t: ChatBridge["t"]) =>
  t("pediu {ago}", { ago });
export const copiedInviteText = (name: string, t: ChatBridge["t"]) =>
  t(
    "Copiei a mensagem com o link da sala e o setup do agent para {name}: cola no WhatsApp.",
    { name },
  );
/** The question before a person goes out of the room, or their request is refused. */
export function removalTitle(
  room: PeopleRoom,
  person: PersonToRemove | null,
  t: ChatBridge["t"],
) {
  const email = person?.email ?? "";
  if (person?.action === "deny")
    return t("Recusar o pedido de {email}?", { email });
  return isInvited(room, email)
    ? t("Cancelar o convite de {email}?", { email })
    : t("Remover {email} desta sala?", { email });
}

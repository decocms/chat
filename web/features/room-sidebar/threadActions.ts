import { copyChatText } from "../chat/clipboard";
import type { Epic } from "../../../shared/room";
import { epicStatus, threadLink, threadMenuStatus } from "./model";
import type { RoomMutations } from "./session";

/**
 * "Copiar link da sala" / "Copiar link da thread": one action for every place that has it. The thread menu
 * (ThreadMenu), the room's menu in the rail (RoomMenu) and the sidebar's top row (RoomActions) call it.
 * `thread` is "main" for the room's own link. `say` shows the result ("Copiado", or why it failed).
 */
export async function copyThreadLink(
  roomId: string,
  thread: string,
  say: (text: string) => void,
  t: (text: string) => string,
): Promise<boolean> {
  try {
    await copyChatText(threadLink(location.href, roomId, thread));
    navigator.vibrate?.(15);
    say(t("Copiado"));
    return true;
  } catch {
    say(t("Não consegui copiar o link."));
    return false;
  }
}

/**
 * "Marcar como feita" / "Reabrir thread": the thread menu (ThreadMenu) and ⌘⇧E (RoomHeader) call it. Done is the
 * drawn state, so a second press right after the first reopens the thread. `say` shows the result.
 */
export async function toggleThreadDone(
  owner: Pick<RoomMutations, "edit" | "drawn">,
  epic: Epic,
  via: "menu" | "shortcut",
  say: (text: string) => void,
  t: (text: string) => string,
): Promise<boolean> {
  const drawn = owner.drawn(epic);
  const reopen = epicStatus(drawn) === "done";
  const ok = await owner.edit(threadMenuStatus(drawn, via));
  say(
    t(
      reopen
        ? ok
          ? "Thread reaberta"
          : "Não deu pra reabrir a thread. Tente de novo."
        : ok
          ? "Thread marcada como feita"
          : "Não deu pra marcar como feita. Tente de novo.",
    ),
  );
  return ok;
}

/**
 * "Fixar thread" / "Desafixar thread" (ThreadMenu): the pin is the room's, so the thread moves to the top of everyone's
 * list (inboxOrder). The drawn pin decides, so a second press right after the first unpins. `say` shows the result.
 */
export async function toggleThreadPin(
  owner: Pick<RoomMutations, "edit" | "drawn">,
  epic: Epic,
  say: (text: string) => void,
  t: (text: string) => string,
): Promise<boolean> {
  const pinned = !owner.drawn(epic).pinned;
  const ok = await owner.edit({ t: "epic.pin", id: epic.id, pinned });
  say(
    t(
      ok
        ? pinned
          ? "Thread fixada"
          : "Thread desafixada"
        : "Não deu pra mudar o pin da thread. Tente de novo.",
    ),
  );
  return ok;
}

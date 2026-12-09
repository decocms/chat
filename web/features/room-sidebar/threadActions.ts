import { copyChatText } from "../chat/clipboard";
import { threadLink } from "./model";

/**
 * "Copiar link da sala" / "Copiar link da thread": one action for every place that has it. The thread menu
 * (ThreadMenu), the room's menu in the rail (RoomMenu) and the main thread's top bar (MainThreadActions) call it.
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

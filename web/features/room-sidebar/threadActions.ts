import { copyChatText } from "../chat/clipboard";
import { CALL_THREAD } from "../../../shared/call";
import type { Epic, Room } from "../../../shared/room";
import { epicStatus, threadLink, threadMenuStatus } from "./model";
import type { RoomMutations } from "./session";
import type { CommandOutcome, RoomCommand } from "../../../shared/commands";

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

export async function dismissThreadNotification(
  request: (
    command: Extract<RoomCommand, { t: "thread.dismiss" }>,
  ) => Promise<CommandOutcome>,
  id: string,
  seenId: number,
  say: (text: string) => void,
  t: (text: string) => string,
) {
  const result = await request({
    t: "thread.dismiss",
    id,
    seen_id: seenId,
    client_id:
      crypto.randomUUID?.() ??
      Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) =>
        part.toString(16).padStart(8, "0"),
      ).join(""),
  });
  say(
    t(
      result.ok
        ? "Notificações dispensadas"
        : result.error === "thread changed"
          ? "A thread tem mensagens novas. Abra a thread e tente de novo."
          : "Não deu pra dispensar as notificações. Tente de novo.",
    ),
  );
  return result;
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
 * Who can rename the open thread: a member of the room, in a thread that is an epic. The room's main thread, the
 * call's chat and a suggestion have no title to rename.
 */
export function canRenameThread(
  room: Pick<Room, "me" | "members" | "epics">,
  thread: string,
): boolean {
  return (
    thread !== "main" &&
    thread !== CALL_THREAD &&
    room.members.includes(room.me) &&
    room.epics.some((epic) => epic.id === thread)
  );
}

/** The title to send, or null when there is nothing to save: an empty title, only spaces, or the title shown now. */
export function renamedTitle(draft: string, shown: string): string | null {
  const title = draft.trim();
  return !title || title === shown.trim() ? null : title;
}

/**
 * Renames a thread (`epic.rename`, broadcast to the room): the top bar's title (desktop) and the phone's ⋮ call it.
 * The new title is drawn at once (RoomMutations); a refused one rolls back and `say` tells why.
 */
export async function renameThread(
  owner: Pick<RoomMutations, "edit">,
  epic: Pick<Epic, "id">,
  title: string,
  say: (text: string) => void,
  t: (text: string) => string,
): Promise<boolean> {
  const ok = await owner.edit({ t: "epic.rename", id: epic.id, title });
  if (!ok) say(t("Não deu pra renomear a thread. Tente de novo."));
  return ok;
}

/** A notice's button: "Desfazer" after "Matar thread". */
export type NoticeAction = { label: string; run: () => void };

/** How long "Thread morta · Desfazer" stays on screen. */
export const THREAD_KILL_UNDO_MS = 5000;

/**
 * "Matar thread" (shared/threadKill.ts): the thread menu (ThreadMenu: the sidebar's row and the thread's card in the
 * chat) and the phone's ⋮ call it. The thread is gone at once (RoomMutations, optimistic), with no confirmation: the
 * notice offers "Desfazer" for THREAD_KILL_UNDO_MS. `leave` runs first when the killed thread is the open one.
 */
export async function killThread(
  owner: Pick<RoomMutations, "kill" | "restore">,
  epic: Pick<Epic, "id">,
  via: "menu" | "card" | "header",
  say: (text: string, action?: NoticeAction) => void,
  t: (text: string) => string,
  leave?: () => void,
): Promise<boolean> {
  const sent = owner.kill(epic.id, via);
  leave?.();
  say(t("Thread morta"), {
    label: t("Desfazer"),
    run: () => {
      void owner
        .restore(epic.id)
        .then((ok) =>
          say(
            t(ok ? "Thread de volta" : "Não deu pra desfazer. Tente de novo."),
          ),
        );
    },
  });
  const ok = await sent;
  if (!ok) say(t("Não deu pra matar a thread. Tente de novo."));
  return ok;
}

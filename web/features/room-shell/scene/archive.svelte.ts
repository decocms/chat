import { errorText } from "../../snackbar/errors";
import type { RoomKind } from "./kind.svelte";
import type { OpenedRoom } from "./openRoom";
import type { SceneRead } from "./types";

/** A room archived for everyone (shared/roomArchive.ts): read-only, with who and when on top and "Restaurar" (any
 *  member) in the banner and in the composer's place. The room's meta carries it (Book.roomSnapshot, the meta event). */
export class RoomArchive {
  #room: OpenedRoom;
  #kind: RoomKind;
  #read: SceneRead;
  restoring = $state(false);
  issue = $state("");
  by = $derived.by(() => {
    const mark = this.#mark;
    if (!mark) return "";
    if (mark.by === this.#kind.me?.email) return this.#room.services.t("Você");
    const name = this.#read.view?.header.room.names?.[mark.by] ?? "";
    return name.split(" ")[0] || mark.by.split("@")[0] || "";
  });
  when = $derived.by(() => {
    const mark = this.#mark;
    if (!mark) return "";
    return new Date(mark.at).toLocaleDateString(
      this.#kind.lang === "en" ? "en" : "pt-BR",
      { day: "numeric", month: "short" },
    );
  });
  constructor(room: OpenedRoom, kind: RoomKind, read: SceneRead) {
    this.#room = room;
    this.#kind = kind;
    this.#read = read;
  }
  get #mark() {
    return this.#read.view?.header.room.book.archived ?? null;
  }
  get on() {
    return !!this.#mark;
  }
  restore = async () => {
    if (this.restoring) return;
    this.restoring = true;
    this.issue = "";
    const { personal, t } = this.#room.services;
    try {
      await personal.api.archive(this.#room.id, false, undefined, "room");
      personal.invalidate();
      void personal.refresh();
    } catch (error) {
      // Never the server's text (snackbar/errors.ts): a known code's line, else the action's.
      this.issue = t(errorText(error, "Não deu para restaurar a sala."));
    } finally {
      this.restoring = false;
    }
  };
}

import { localTimes } from "../../chat/time";
import { epicStatus, isThreadDoneKey } from "../../room-sidebar/model";
import {
  copyThreadLink,
  killThread,
  renameThread,
  toggleThreadDone,
} from "../../room-sidebar/threadActions";
import { canDebate, openDebate } from "../../debate/form";
import type { HeaderPlace } from "./place.svelte";
import type { RoomHeaderProps } from "./types";

type Notice = NonNullable<RoomHeaderProps["header"]["vb"]["notice"]>;
/** What you do to the open thread from the bar: its link, its name, done, and its end. */
export class HeaderThread {
  /** The rename dialog. */
  renaming = $state(false);
  title = $state.raw("");
  #id = $state.raw("");
  #props: RoomHeaderProps;
  #place: HeaderPlace;
  constructor(props: RoomHeaderProps, place: HeaderPlace) {
    this.#props = props;
    this.#place = place;
    // Another thread, or the right to rename gone: the dialog closes without saving.
    $effect(() => {
      if (!place.renamable || place.thread !== this.#id) this.renaming = false;
    });
  }
  #notice: Notice = (text, action) =>
    this.#props.header.vb.notice?.(text, action);
  /** "Copiar link da thread" in ⋮ (the phone's, and a computer's with no hover), before "Renomear thread", as the thread
   *  menu (ThreadMenu) and the desktop app's (Pamela, 2026-12-17: the same items in both apps). With the foot bar it is
   *  in ⋮ too, the room's link in its main thread: the bar keeps only the items that switch screens (Gui, deco.chat
   *  thread 08810332 msg 4110; Gimenes msg 4125). */
  copyLink = () => {
    const { current, header } = this.#props;
    if (!current()) return;
    void copyThreadLink(
      header.room.id,
      header.thread,
      this.#notice,
      header.vb.t,
    );
  };
  /** "Liberar conversa" in ⋮: the open thread can have a debate. */
  get debatable() {
    return canDebate(this.#props.header.room, this.#place.epic);
  }
  debate = () => {
    const { epic } = this.#place;
    if (this.#props.current() && epic) openDebate(epic.id);
  };
  kill = () => {
    const { back, current, header } = this.#props,
      { epic, killable } = this.#place;
    if (!current() || !epic || !killable) return;
    void killThread(
      header.owner,
      epic,
      "header",
      this.#notice,
      header.vb.t,
      () => back(epic.id),
    );
  };
  openRename = () => {
    const { current, header } = this.#props,
      { epic, renamable } = this.#place;
    if (!current() || !epic || !renamable) return;
    this.title = localTimes(header.owner.drawn(epic).title);
    this.#id = epic.id;
    this.renaming = true;
  };
  rename = (title: string) => {
    const { current, header } = this.#props;
    if (!current() || this.#id !== header.thread) return;
    void renameThread(
      header.owner,
      { id: this.#id },
      title,
      this.#notice,
      header.vb.t,
    );
  };
  /** ⌘⇧E: the open thread is done, or open again (like WhatsApp). The main thread has none. A field that binds the keys
   *  handles them first: the composer's code block (markdownShortcut) stops them. True: the keys were these. */
  doneKey(event: KeyboardEvent, mac: boolean) {
    if (!isThreadDoneKey(event, mac)) return false;
    const { header, list } = this.#props,
      { epic } = this.#place;
    if (!epic || event.repeat || event.isComposing) return true;
    event.preventDefault();
    const closing = epicStatus(header.owner.drawn(epic)) !== "done";
    // Read now: Done beside the Home's list moves on, and this header may be gone when the answer comes.
    const notice = header.vb.notice;
    void toggleThreadDone(
      header.owner,
      epic,
      "shortcut",
      (text, action) => notice?.(text, action),
      header.vb.t,
    );
    // Beside the Home's list, marking it done moves the list on at once (as the status control does), after the edit
    // has its epic.
    if (list && closing) list.ondone(epic.id);
    return true;
  }
}

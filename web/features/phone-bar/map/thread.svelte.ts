import { canKillThread } from "../../../../shared/threadKill";
import { localTimes } from "../../chat/time";
import {
  canRenameThread,
  copyThreadLink,
  killThread,
  renameThread,
  type NoticeAction,
} from "../../room-sidebar/threadActions";
import type { PhoneRoomMapProps } from "./types";

/** What you do to the open thread from the map: its link, its name, and its end. It lives as long as the room's bar: the
 *  rename dialog opens when the map has closed. Made while the component starts (it has an effect). */
export class MapThread {
  #props: PhoneRoomMapProps;
  renamable = $derived.by(() => {
    const { at, header } = this.#props;
    return !!at.epic && canRenameThread(header.room, header.thread);
  });
  killable = $derived.by(() => {
    const { at, header } = this.#props;
    return !!at.epic && canKillThread(at.epic, header.room.me);
  });
  /** The rename dialog. */
  renaming = $state.raw(false);
  title = $state.raw("");
  #id = $state.raw("");
  constructor(props: PhoneRoomMapProps) {
    this.#props = props;
    // Another thread, or the right to rename gone: the dialog closes without saving.
    $effect(() => {
      if (!this.renamable || props.header.thread !== this.#id)
        this.renaming = false;
    });
  }
  #say = (text: string, action?: NoticeAction) =>
    this.#props.header.vb.notice?.(text, action);
  copyLink = () => {
    const { current, header, layout } = this.#props;
    if (!current()) return;
    // In the press itself: a phone's clipboard refuses it after the map has closed.
    void copyThreadLink(header.room.id, header.thread, this.#say, header.vb.t);
    layout.closeLayer();
  };
  openRename = () => {
    const { epic } = this.#props.at;
    if (!epic || !this.renamable) return;
    this.#id = epic.id;
    this.title = localTimes(this.#props.header.owner.drawn(epic).title);
    this.renaming = true;
  };
  rename = (title: string) => {
    const { current, header } = this.#props;
    if (!current() || this.#id !== header.thread) return;
    void renameThread(
      header.owner,
      { id: this.#id },
      title,
      this.#say,
      header.vb.t,
    );
  };
  kill = () => {
    const { at, back, header } = this.#props,
      { epic } = at;
    if (!epic || !this.killable) return;
    void killThread(header.owner, epic, "header", this.#say, header.vb.t, () =>
      back(epic.id),
    );
  };
}

import { CHANNEL_NAME, isChatChannelId } from "../../../shared/dm";
import type { ApplicationRoomPresentation } from "../application/shellTypes";
import { localTimes } from "../chat/time";
import { paneLabel } from "../documents/paneIcons";
import type { RoomLayoutController } from "../room-layout/types";
import { isGroupBook } from "../room-scope/groupBook";
import { dmPeer } from "../room-scope/model";
import { roomSubtitle } from "../room-shell/phoneSubtitle";
import type { SidePanelItem } from "../room-shell/sidePanel";
import { epicStatus, threadTitle } from "../room-sidebar/model";
import type { ThreadHeaderProps } from "../room-sidebar/types";
import { barLine, failedFile, threadLine, topLine, type Unsent } from "./model";

export type PhonePlaceProps = {
  presentation: ApplicationRoomPresentation;
  header: ThreadHeaderProps;
  layout: RoomLayoutController;
  panes: readonly SidePanelItem[];
  /** The smart Inbox. */
  solo: boolean;
  agentsOnline: number;
  /** The chosen filter of the threads list, while it is on screen. */
  filter?: string;
};

/** Where you are in a room on a phone, and its names: for its bar and its drawer. */
export class PhonePlace {
  #props: PhonePlaceProps;
  #geometry: () => ReturnType<RoomLayoutController["read"]>;
  #decisions: () => boolean;
  /** The layout and "the decisions are open" are stores: the component reads them. */
  constructor(
    props: PhonePlaceProps,
    geometry: () => ReturnType<RoomLayoutController["read"]>,
    decisions: () => boolean,
  ) {
    this.#props = props;
    this.#geometry = geometry;
    this.#decisions = decisions;
  }
  t = (text: string, vars?: Record<string, string | number>) =>
    this.#props.presentation.services.t(text, vars);
  get room() {
    return this.#props.header.room;
  }
  /** What is on screen: the threads list, a pane, or the conversation. */
  here = $derived.by(() => {
    const { sheet, pane } = this.#geometry();
    if (sheet === "side") return "threads" as const;
    if (sheet !== "doc") return "chat" as const;
    return pane === "doc" && this.#decisions() ? ("decisions" as const) : pane;
  });
  epic = $derived.by(() =>
    this.room.epics.find((item) => item.id === this.#props.header.thread),
  );
  get roomTitle() {
    return this.#props.solo ? CHANNEL_NAME : (this.room.book.title ?? "");
  }
  /** The open thread's title; null in the room's own conversation. */
  threadName = $derived.by(() => {
    const { header } = this.#props,
      { book } = this.room;
    if (book.dm || isGroupBook(book)) return null;
    return (
      (this.epic
        ? localTimes(header.owner.drawn(this.epic).title)
        : threadTitle(this.room, header.thread)) || null
    );
  });
  get title() {
    const { here } = this;
    if (here === "chat") return this.threadName ?? this.roomTitle;
    if (here === "threads") return this.roomTitle;
    return (
      this.#props.panes.find((item) => item.pane === here)?.label ??
      paneLabel(here, this.#props.presentation.services.language === "en")
    );
  }
  get subtitle() {
    const { room, t } = this;
    if (room.book.dm) {
      const peer = dmPeer(room);
      return peer && room.online.includes(peer) ? t("online") : "";
    }
    if (this.#props.solo) return t("Seu Inbox · resumo só seu");
    return isChatChannelId(room.id)
      ? ""
      : roomSubtitle(room, this.#props.agentsOnline, t);
  }
  /** "1 de 3 tarefas", of the open thread. */
  get tasks() {
    const tasks = this.epic?.tasks ?? [];
    return tasks.length
      ? this.t("{done} de {total} tarefas", {
          done: tasks.filter((task) => task.done).length,
          total: tasks.length,
        })
      : "";
  }
  /** The open thread's line in the map, as drawn: your own "Feito" shows at once, before the room answers. */
  get mapLine() {
    return threadLine(
      this.epic && this.#props.header.owner.drawn(this.epic),
      this.tasks,
      this.t,
    );
  }
  /** The second line, when nothing else asks for it. */
  get normal() {
    if (this.here === "threads") return this.#props.filter ?? this.subtitle;
    if (this.here !== "chat") return this.threadName ?? this.roomTitle;
    return this.threadName === null
      ? this.subtitle
      : [this.roomTitle, this.tasks].filter(Boolean).join(" · ");
  }
  /** The second line of the bar. `unsent`: what the composer has that you did not send (null: nothing, or it cannot open
   *  here). */
  barLine(waiting: boolean, unsent: string | null, draft: Unsent | undefined) {
    return barLine(
      {
        waiting: waiting && this.here !== "threads",
        failed: draft ? failedFile(draft.attachments, this.t) : null,
        draft: unsent,
        normal: this.normal,
      },
      this.t,
    );
  }
  /** The second line of the bar in a conversation. */
  topLine(waiting: boolean) {
    return topLine(
      {
        waiting,
        // As drawn: your own "Feito" shows at once, before the room answers.
        done:
          !!this.epic &&
          epicStatus(this.#props.header.owner.drawn(this.epic)) === "done",
        room: this.roomTitle,
        normal: this.normal,
      },
      this.t,
    );
  }
}

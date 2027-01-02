import { untrack } from "svelte";
import type { ApplicationRoute } from "../../app-navigation/router";
import {
  INBOX_PAGE,
  inboxFoot,
  type InboxBinding,
  type InboxSnapshot,
} from "../../application/inbox";
import type { ScopedForYou } from "../../room-sidebar/inbox";
import { dismissedThreads, listedThreads } from "./forYou";
import type { RoomKind } from "./kind.svelte";
import type { OpenedRoom } from "./openRoom";
import type { SceneRead } from "./types";

/** "Pra você" in the room's own threads list: its pages, read with the room, on a phone too, so its threads panel opens
 *  with rows. */
export class RoomThreads {
  #room: OpenedRoom;
  #kind: RoomKind;
  #read: SceneRead;
  #list: { readonly now: InboxSnapshot };
  #shows = $derived.by(() => this.#canShow());
  #dismissed = $derived.by(() =>
    dismissedThreads(this.#room.services.personal.facts.current, this.#room.id),
  );
  forYou: ScopedForYou | undefined = $derived.by(() =>
    this.#shows ? this.#scoped(this.#list.now) : undefined,
  );
  constructor(
    room: OpenedRoom,
    kind: RoomKind,
    read: SceneRead,
    list: { readonly now: InboxSnapshot },
  ) {
    this.#room = room;
    this.#kind = kind;
    this.#read = read;
    this.#list = list;
    $effect(() => {
      const { binding } = this.#list.now;
      if (this.#shows && !binding)
        untrack(() => room.inbox.open(undefined, this.#here));
      else if (!this.#shows && binding) untrack(() => room.inbox.close());
    });
  }
  #canShow() {
    const { conversation, smart, beside, channel, member, me } = this.#kind;
    if (conversation || smart || beside || channel) return false;
    const { route } = this.#read.app;
    return (
      route.kind === "room" &&
      route.target.roomId === this.#room.id &&
      member &&
      !!me &&
      this.#room.current()
    );
  }
  /** A page that keeps this list: this room's, not the one beside the Home's list. */
  #here = (route: ApplicationRoute) =>
    this.#room.current() &&
    route.kind === "room" &&
    route.target.roomId === this.#room.id &&
    (!route.target.inbox || this.#room.layout.read().mobile);
  /** Runs `act` with the list's reader now, not the one of when the row was drawn. */
  #bound(act: (binding: InboxBinding) => void) {
    const { binding } = untrack(() => this.#list.now);
    if (binding) act(binding);
  }
  #dismiss: NonNullable<ScopedForYou["dismiss"]> = (
    thread,
    seenId,
    at,
    say,
  ) => {
    const { inbox, id, services } = this.#room;
    const { binding } = untrack(() => this.#list.now);
    if (!binding || !inbox.owns(binding)) return false;
    void inbox.dismiss(
      binding,
      { book_id: id, thread, ts: at },
      seenId,
      say,
      services.t,
    );
    return true;
  };
  #refresh = () =>
    this.#bound((binding) => this.#room.inbox.refreshSoon(binding));
  #more = () =>
    this.#bound((binding) => void this.#room.inbox.loadMore(binding));
  #retry = () =>
    inboxFoot(
      this.#room.inbox,
      untrack(() => this.#list.now),
    ).onretry();
  #scoped(list: InboxSnapshot): ScopedForYou {
    const ready = list.phase === "ready";
    return {
      ids: listedThreads(list),
      complete: list.scopeComplete,
      previewLimit: INBOX_PAGE,
      loading:
        list.phase === "idle" ||
        (list.phase === "loading" && !list.threads.length),
      paging: list.more,
      dismissed: this.#dismissed,
      dismiss: this.#dismiss,
      replicaChanged: ready ? this.#refresh : undefined,
      retry:
        list.phase === "error" || list.moreFailed ? this.#retry : undefined,
      more: ready && list.next ? this.#more : undefined,
    };
  }
}

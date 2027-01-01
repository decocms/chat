<script lang="ts">
  import { untrack } from "svelte";
  import { roomRow } from "../../../../shared/state/select";
  import Popover from "../../../lib/studio/Popover.svelte";
  import PopoverContent from "../../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../../lib/studio/PopoverTrigger.svelte";
  import RailRoom from "../../app-navigation/RailRoom.svelte";
  import type { RoomSummary } from "../../home/model";
  import type { BrowserApplicationServices } from "../browser";
  import type { PinnedThreads } from "../pinnedThreads";
  import PinnedRoomThreads from "./PinnedRoomThreads.svelte";
  import type { Pins } from "./pins.svelte";
  /** A pinned room's tile, and the small list beside it: the pointer resting on the tile (150 ms) or → opens it, Esc
   *  closes it. */
  const props: {
    room: RoomSummary;
    services: BrowserApplicationServices;
    pinned: PinnedThreads;
    pins: Pins;
    /** The open room, and its open thread (`room/thread`). */
    selected: boolean;
    thread: string | null;
    /** The rail shows names. */
    named: boolean;
    ago: (ts: number) => string;
  } = $props();
  const { personal, facts, t } = untrack(() => ({
    personal: props.services.personal.state,
    facts: props.services.personal.facts,
    t: props.services.t,
  }));
  const row = () => roomRow(facts.current, props.room.id);
  const label = () =>
    t("Suas threads em {room}", { room: props.room.title ?? "deco.chat" });
  const shown = () => props.pins.open === props.room.id;
  const show = (next: boolean) => props.pins.show(props.room.id, next);
  const clicked = () => props.pins.clicked();
  const keydown = (event: KeyboardEvent) => {
    if (event.key !== "ArrowRight") return;
    event.preventDefault();
    props.pins.showFromKeyboard(props.room.id);
  };
  // A hover never takes the focus from where you type; → does.
  const focusOnOpen = (event: Event) => {
    if (!props.pins.keyboard) event.preventDefault();
  };
  const focusOnClose = (event: Event) => {
    if (!props.pins.keyboard) event.preventDefault();
    props.pins.closed();
  };
  const leave = (target: { roomId: string; thread?: string }) => {
    props.pins.close();
    props.services.actions.navigate(target);
  };
</script>

<div role="listitem" data-pinned-room={props.room.id}>
  <Popover bind:open={shown, show}
    ><PopoverTrigger openOnHover openDelay={150} closeDelay={150}>
      {#snippet child({ props: trigger })}<div
          {...trigger}
          aria-keyshortcuts="ArrowRight"
          onclick={clicked}
          onkeydown={keydown}
        >
          <RailRoom
            room={props.room}
            lang={props.services.language === "en" ? "en" : "pt"}
            tip={false}
            named={props.named}
            onBlock
            now={personal.current.now}
            selected={props.selected}
            news={row()?.news ?? null}
            waiting={row()?.red ?? 0}
            onnavigate={props.services.navigation.callbacks.navigate}
            onmenu={props.services.navigation.openMenu}
          />
        </div>{/snippet}
    </PopoverTrigger><PopoverContent
      side="right"
      align="start"
      sideOffset={8}
      collisionPadding={8}
      aria-label={label()}
      data-pinned-room-threads={props.room.id}
      class="flex max-h-(--bits-popover-content-available-height) w-80 flex-col p-0"
      onOpenAutoFocus={focusOnOpen}
      onCloseAutoFocus={focusOnClose}
      ><PinnedRoomThreads
        room={props.room}
        services={props.services}
        pinned={props.pinned}
        selected={props.thread}
        ago={props.ago}
        onleave={leave}
      /></PopoverContent
    ></Popover
  >
</div>

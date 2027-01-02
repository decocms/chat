<script lang="ts" module>
  import type { ComposerProps } from "../composer/types";
  import type { ComponentProps, Snippet } from "svelte";
  import PhoneRoomMap from "./PhoneRoomMap.svelte";
  import type { PhonePlaceProps } from "./place.svelte";

  type PhoneRoomBarProps = PhonePlaceProps &
    Pick<
      ComponentProps<typeof PhoneRoomMap>,
      | "current"
      | "back"
      | "onPane"
      | "onagents"
      | "onstartcall"
      | "onstartcallplain"
    > & {
      composer: ComposerProps | null;
      /** The composer can open here. */
      writes: boolean;
      composing: boolean;
      /** A voice message waits in the composer. */
      recording: boolean;
      /** The composer's slot has something that waits for you. */
      waits: boolean;
      oncompose(): void;
      /** Over the threads list, the pencil starts a thread. */
      onnewthread?: () => void;
      /** The room's tabs, in the place of the bar's row. */
      roomTabs?: Snippet;
    };
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { recordSettingsUsage } from "../account/api";
  import { docDecisionsOpen } from "../documents/decisionsInDoc";
  import { BarTurns } from "./barTurns.svelte";
  import { draftOf, pencilLook, unsentText } from "./model";
  import PhoneBarRow from "./PhoneBarRow.svelte";
  import { PhonePlace } from "./place.svelte";
  /**
   * The phone's bar at the foot of a room's list and of its panes (docs/design.md, "The phone's bottom bar"): Back, where
   * you are (a tap opens the map), and the pencil. It takes the place of the room's top bar and of its foot bar, for the
   * people who have the flag (src/flags.ts `phoneBarOn`). Over a pane the composer opens in its place. A conversation
   * has its field there, and its names and Back are at the top (PhoneRoomTop). The search has only its field at the top
   * (RoomHeader). The map of all is here.
   */
  const props: PhoneRoomBarProps = $props();
  const { layer, state: geometry } = untrack(() => props.layout);
  const at = new PhonePlace(
    props,
    () => geometry.current,
    () => docDecisionsOpen.current,
  );
  const turns = new BarTurns(
    () => props.composing,
    () => at.here === "search",
    () => props.current(),
  );

  // What you left unsent, in the thread that the composer writes to.
  const draft = $derived(props.composer ? draftOf(props.composer) : undefined);
  const unsent = $derived(
    props.writes && at.here !== "threads"
      ? unsentText(draft?.current, props.recording)
      : null,
  );
  const line = $derived(at.barLine(props.waits, unsent, draft?.current));

  // The page before: a pane's own entry closes to where it opened, the rest is the history's back (RoomScene `back`).
  const goBack = turns.press(() => {
    const { thread } = props.header;
    const threadsPage = at.here === "threads" && thread === "main";
    if (at.here !== "chat" && !threadsPage) props.layout.closeSheet();
    else props.back(thread);
  });
  const openMap = turns.press(() => {
    recordSettingsUsage({ section: "phone_bar", kind: "map" });
    props.layout.openLayer("map");
  });
  const write = () => {
    if (at.here === "threads") return props.onnewthread;
    return props.writes ? props.oncompose : undefined;
  };
  const pencil = turns.press(() => {
    recordSettingsUsage({ section: "phone_bar", kind: "compose" });
    write()?.();
  });
  function closeComposer(event: KeyboardEvent) {
    if (
      event.key !== "Escape" ||
      event.defaultPrevented ||
      !props.composing ||
      // A dialog over the composer has its own Escape.
      layer.current === "dialog" ||
      !props.current()
    )
      return;
    event.preventDefault();
    props.layout.closeLayer();
  }
</script>

<svelte:window
  onkeydowncapture={turns.noteKey}
  onpointerdowncapture={turns.notePointer}
  onclickcapture={turns.noteClose}
  onkeydown={closeComposer}
/>

{#if props.roomTabs}{@render props.roomTabs()}{:else if at.here !== "chat" && at.here !== "search"}<PhoneBarRow
    bind:root={turns.root}
    t={at.t}
    title={at.title}
    {line}
    place={at.here}
    onback={goBack}
    onplace={openMap}
    pencil={write() ? pencilLook(at.here === "threads", unsent, at.t) : null}
    onwrite={pencil}
    returns={turns.returns}
  />{/if}
<PhoneRoomMap
  here={at.here}
  roomTitle={at.roomTitle}
  threadName={at.threadName}
  tasks={at.tasks}
  subtitle={at.subtitle}
  presentation={props.presentation}
  header={props.header}
  layout={props.layout}
  current={props.current}
  back={props.back}
  panes={props.panes}
  solo={props.solo}
  onPane={props.onPane}
  onagents={props.onagents}
  onstartcall={props.onstartcall}
  onstartcallplain={props.onstartcallplain}
/>

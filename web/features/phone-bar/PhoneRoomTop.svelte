<script lang="ts">
  import { untrack } from "svelte";
  import { recordSettingsUsage } from "../account/api";
  import { searchPlaceholder } from "../chat/roomSearch";
  import { docDecisionsOpen } from "../documents/decisionsInDoc";
  import PhoneTopRow from "./PhoneTopRow.svelte";
  import { RowTurns } from "./rowTurns.svelte";
  import { PhonePlace, type PhonePlaceProps } from "./place.svelte";
  /** The one row at the top of a conversation on a phone, for the people who have the phone's bar: Back, where you are (a
   *  tap opens the map) and the search. The field is at the foot (docs/design.md, "The phone's bottom bar"). A list and
   *  a pane have PhoneRoomBar, and nothing here. */
  const props: PhonePlaceProps & {
    current(): boolean;
    back(expectedThread: string): void;
    /** The composer's slot has something that waits for you. */
    waits: boolean;
    onsearch(): void;
    threadsPage?: boolean;
    onnewthread?: () => void;
  } = $props();
  const geometry = untrack(() => props.layout.state);
  const at = new PhonePlace(
    props,
    () => geometry.current,
    () => docDecisionsOpen.current,
  );
  const { t } = at;
  const turns = new RowTurns(
    () => at.here,
    () => props.current(),
  );
  const back = turns.press(() => props.back(props.header.thread));
  const openMap = turns.press(() => {
    recordSettingsUsage({ section: "phone_bar", kind: "map" });
    props.layout.openLayer("map");
  });
  const search = turns.press(() => {
    recordSettingsUsage({ section: "phone_bar", kind: "search" });
    props.onsearch();
  });
</script>

<svelte:window
  onkeydowncapture={turns.noteKey}
  onpointerdowncapture={turns.notePointer}
/>

{#if at.here === "chat" || (props.threadsPage && at.here === "threads")}<PhoneTopRow
    bind:searchButton={turns.search}
    {t}
    title={props.threadsPage ? at.roomTitle : at.title}
    line={at.topLine(props.waits)}
    searchLabel={searchPlaceholder(at.room.book, t)}
    onback={back}
    onplace={openMap}
    onsearch={search}
    newThread={props.threadsPage && props.onnewthread
      ? turns.press(props.onnewthread)
      : undefined}
  />{/if}

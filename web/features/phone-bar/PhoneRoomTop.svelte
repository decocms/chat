<script lang="ts">
  import { tick, untrack } from "svelte";
  import { recordSettingsUsage } from "../account/api";
  import { searchPlaceholder } from "../chat/roomSearch";
  import { epicStatus } from "../room-sidebar/model";
  import { BAR_GUARD_MS, topLine } from "./model";
  import PhoneTopRow from "./PhoneTopRow.svelte";
  import { focusButton, focusLost, heldButton } from "./rowFocus";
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
  } = $props();
  const at = new PhonePlace(props);
  const { t } = at;
  const line = $derived(
    topLine(
      {
        waiting: props.waits,
        done: !!at.epic && epicStatus(at.epic) === "done",
        room: at.roomTitle,
        normal: at.normal,
      },
      t,
    ),
  );
  const openMap = () => {
    recordSettingsUsage({ section: "phone_bar", kind: "map" });
    props.layout.openLayer("map");
  };
  const search = () => {
    recordSettingsUsage({ section: "phone_bar", kind: "search" });
    props.onsearch();
  };
  /** A search that closes comes back under the finger that closed it: its second tap is not a press. */
  let quietUntil = 0;
  const press = (run: () => void) => () => {
    if (props.current() && performance.now() >= quietUntil) run();
  };
  // Closed with the keyboard, the search leaves the focus on what opens it again.
  let button = $state.raw<HTMLElement | null>(null),
    byKey = false,
    from = untrack(() => at.here);
  function noteKey(event: KeyboardEvent) {
    byKey =
      event.key === "Escape" ||
      ((event.key === "Enter" || event.key === " ") &&
        event.target instanceof Element &&
        !!event.target.closest("[data-phone-back], [data-phone-bar-back]"));
  }
  // Before the row or the bar goes: what had the focus in it has it in the other one after.
  let held: string | null = null;
  $effect.pre(() => {
    void at.here;
    held = heldButton();
  });
  $effect(() => {
    const was = from,
      to = held;
    from = at.here;
    if (was === from) return;
    if (from === "chat") quietUntil = performance.now() + BAR_GUARD_MS;
    if (from !== "chat" || was !== "search" || !byKey) {
      if (to)
        void tick().then(() => {
          if (props.current() && focusLost()) focusButton(to);
        });
      return;
    }
    byKey = false;
    void tick().then(() => {
      if (props.current()) button?.focus({ preventScroll: true });
    });
  });
</script>

<svelte:window
  onkeydowncapture={noteKey}
  onpointerdowncapture={() => (byKey = false)}
/>

{#if at.here === "chat"}<PhoneTopRow
    bind:searchButton={button}
    {t}
    title={at.title}
    {line}
    searchLabel={searchPlaceholder(at.room.book, t)}
    onback={press(() => props.back(props.header.thread))}
    onplace={press(openMap)}
    onsearch={press(search)}
  />{/if}

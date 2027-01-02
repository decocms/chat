<script lang="ts" module>
  import type { ComposerProps } from "../composer/types";
  import type { PhoneRoomMapProps } from "./map/types";
  import type { PhonePlaceProps } from "./place.svelte";
  import type { RowGuard } from "./rowGuard.svelte";

  export type PhoneRoomRowProps = PhonePlaceProps &
    Omit<PhoneRoomMapProps, "at" | "foot"> & {
      composer: ComposerProps | null;
      /** The composer can open here. */
      writes: boolean;
      /** A voice message waits in the composer. */
      recording: boolean;
      /** The composer's slot has something that waits for you. */
      waits: boolean;
      oncompose(): void;
      within?: "field" | "drawer";
      returns?: boolean;
      /** The same one for the three places. */
      guard: RowGuard;
    };
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { recordSettingsUsage } from "../account/api";
  import { docDecisionsOpen } from "../documents/decisionsInDoc";
  import { hasThreads } from "./map/places";
  import { MapTravel } from "./map/travel";
  import { pencilLook, type RoomTab } from "./model";
  import PhoneBarRow from "./PhoneBarRow.svelte";
  import { PhonePlace } from "./place.svelte";
  import { RowWords } from "./rowWords.svelte";
  /** The bar of this room, in one of its three places (PhoneBarRow): what it says and where its buttons go. */
  const props: PhoneRoomRowProps = $props();
  const { geometry, application, guard } = untrack(() => ({
    geometry: props.layout.state,
    application: props.presentation.services.state,
    guard: props.guard,
  }));
  const at = new PhonePlace(
    props,
    () => geometry.current,
    () => docDecisionsOpen.current,
  );
  const travel = new MapTravel(props, at, () => application.current.route);
  const drawer = () => props.within === "drawer";

  const words = new RowWords(props, at);
  const listed = () => at.here === "chat" || at.here === "threads";
  const tab = (): RoomTab | undefined => {
    if (!listed() || !hasThreads(at.room, props.solo)) return undefined;
    return at.here === "chat" && props.header.thread === "main"
      ? "chat"
      : "threads";
  };
  function pick(tab: RoomTab) {
    guard.press(() => {
      recordSettingsUsage({ section: "phone_bar", kind: "tabs" });
      travel.place(tab);
    })();
  }
  // In the drawer it closes the drawer. Else the page before: a pane's own entry closes to where it opened, the rest is
  // the history's back (RoomScene `back`).
  const goBack = guard.press(() => {
    if (drawer()) return props.layout.closeLayer();
    const { thread } = props.header,
      page = at.here === "chat" || (at.here === "threads" && thread === "main");
    if (page) props.back(thread);
    else props.layout.closeSheet();
  });
  const open = () => {
    recordSettingsUsage({ section: "phone_bar", kind: "map" });
    props.layout.openLayer("map");
  };
  const toggle = guard.press(() =>
    drawer() ? props.layout.closeLayer() : open(),
  );
  const pull = guard.pull(open);
  const write = guard.press(() => {
    recordSettingsUsage({ section: "phone_bar", kind: "compose" });
    if (drawer()) props.layout.closeLayer(props.oncompose);
    else props.oncompose();
  });
</script>

<PhoneBarRow
  t={at.t}
  title={at.title}
  line={words.line}
  place={at.here}
  within={props.within}
  tab={tab()}
  onpick={pick}
  pencil={props.writes && !listed() ? pencilLook(words.unsent, at.t) : null}
  onback={goBack}
  onplace={toggle}
  onpull={pull}
  onwrite={write}
  returns={props.returns}
/>

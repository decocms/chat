<script lang="ts" module>
  // The sidebar's rows are small (like a room's epics); the phone's list keeps the big avatar.
  const LOOK = {
    sidebar: { size: "xs", surface: "sidebar" },
    list: { size: "md", surface: "background" },
  } as const;
</script>

<script lang="ts">
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import type { HomeLanguage } from "../home/copy";
  import {
    callText,
    roomIcon,
    targetHref,
    type DmEntry,
    type RoomSummary,
    type RoomTarget,
  } from "../home/model";
  import RoomRow from "./RoomRow.svelte";
  import type { RoomRow as Row } from "../../../shared/state/select";
  /**
   * A room as a row: its avatar with the rail's badges (unread, ✻, waits)
   * and its name. A DM passes `dm`: the other person's name and face stand
   * for it ("Você" reads `selfLabel`).
   */
  const props: {
    room: RoomSummary;
    dm?: DmEntry;
    selfLabel?: string;
    /** Who wrote since you read it (the state module's `roomRow`). */
    news: Row["news"];
    /** The red number here (the state module's `badge`, shared/state/select.ts). */
    waiting: number;
    now: number;
    lang: HomeLanguage;
    selected?: boolean;
    variant?: keyof typeof LOOK;
    onnavigate: (target: RoomTarget) => void;
  } = $props();
  const title = $derived(
    props.dm
      ? props.dm.self
        ? (props.selfLabel ?? "")
        : props.dm.name
      : (props.room.title ?? "deco.chat"),
  );
  const look = $derived(LOOK[props.variant ?? "sidebar"]);
  // A DM shows the other person's email: names and photos can be anyone's (Gui #7256).
  const email = () =>
    props.dm && !props.dm.self && props.dm.name !== props.dm.email
      ? props.dm.email
      : undefined;
  const target = () => ({ roomId: props.room.id });
  const href = () => targetHref(target());
  const open = () => props.onnavigate(target());
</script>

<RoomRow
  href={href()}
  label={title}
  meta={email()}
  selected={props.selected}
  variant={props.variant}
  onopen={open}
>
  <!-- A DM row has no left dot: a DM with news already shows its red number in the rail (RailDm), two signals for one
    (Gimenes). -->
  {#snippet leading()}<RoomAvatar
      size={look.size}
      {title}
      icon={roomIcon(props.room)}
      person={props.dm}
      presence={null}
      lang={props.lang}
      surface={look.surface}
      unread={props.selected || props.dm ? null : props.news}
      busy={(props.room.busy_until ?? 0) > props.now}
      waiting={props.waiting}
      call={callText(props.room, props.lang) || null}
    />{/snippet}
</RoomRow>

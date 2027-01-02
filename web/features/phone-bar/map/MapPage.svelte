<script lang="ts" module>
  const HERE = {
    thread: "Nesta thread",
    conversation: "Nesta conversa",
    room: "Nesta sala",
  } as const;
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { badge } from "../../../../shared/state/select";
  import type { MapLevel } from "./level.svelte";
  import MapActions from "./MapActions.svelte";
  import MapHead from "./MapHead.svelte";
  import MapHere from "./MapHere.svelte";
  import MapPlaces from "./MapPlaces.svelte";
  import MapRooms from "./MapRooms.svelte";
  import MapThreadUnder from "./MapThreadUnder.svelte";
  import { callLabel, isConversation, roomPlaces } from "./places";
  import { mapRooms, NO_ROOMS } from "./rooms";
  import type { MapThread } from "./thread.svelte";
  import { MapTravel } from "./travel";
  import type { PhoneRoomMapProps } from "./types";
  /** The drawer's first level: what belongs to the page that it opens over. */
  const {
    props,
    level,
    thread,
  }: { props: PhoneRoomMapProps; level: MapLevel; thread: MapThread } =
    $props();
  const { at, application, personal, services } = untrack(() => {
    const { services } = props.presentation;
    return {
      at: props.at,
      application: services.state,
      personal: services.personal,
      services,
    };
  });
  const { t } = at;
  const travel = new MapTravel(
    untrack(() => props),
    at,
    () => application.current.route,
  );
  const lang = () => (services.language === "en" ? "en" : "pt");
  const me = () => personal.state.current.me;
  /** Over a list or a pane, the open thread is a place to go back to. */
  const inThread = () => at.here === "chat" && at.threadName !== null;
  const overThread = () => at.here !== "chat" && at.threadName !== null;
  /** The page is the conversation or the threads list, not a pane. */
  const listed = () => at.here === "chat" || at.here === "threads";
  const head = () =>
    inThread()
      ? {
          title: at.threadName!,
          subtitle: [at.roomTitle, at.mapLine].filter(Boolean).join(" · "),
        }
      : { title: at.roomTitle, subtitle: at.subtitle };
  /** What the drawer is about: its title, and its link. */
  const about = () =>
    inThread() ? "thread" : isConversation(at.room) ? "conversation" : "room";
  const places = $derived(roomPlaces(props, lang() === "en"));
  // Before the drawer has slid shut the row is empty already: a closed map counts no room.
  const rooms = $derived(
    level.open
      ? mapRooms(personal.facts.current, me(), at.room.id, lang())
      : NO_ROOMS,
  );
  /** In a DM or a group the call is one of the large places. */
  const calls = () =>
    props.onstartcall && !places.main.some(({ id }) => id === "call");
  const call = () => travel.start(props.onstartcall);
  const plainCall = () => travel.start(props.onstartcallplain);
  const rename = () => travel.go(thread.openRename);
  const kill = () => travel.go(thread.kill);
</script>

<MapHead
  {t}
  lang={lang()}
  room={at.room}
  me={me()}
  solo={props.solo}
  icon={props.header.roomIcon}
  {...head()}
/>
{#if at.threadName !== null && overThread()}<MapThreadUnder
    {t}
    name={at.threadName}
    onclick={travel.thread}
  />{/if}
<MapHere
  {t}
  header={props.header}
  epic={inThread() ? at.epic : undefined}
  filters={at.here === "threads" ? props.filters : null}
  onpicked={level.close}
/>
<MapPlaces
  {t}
  title={t(HERE[about()])}
  main={places.main}
  rest={places.rest}
  onpick={travel.place}
  onagents={props.onagents && travel.agents}
/>
{#if listed()}<MapActions
    {t}
    about={about()}
    pinned={props.pinned && !inThread() ? (at.room.pins?.length ?? 0) : 0}
    callLabel={callLabel(at.room, t)}
    onpins={level.pins}
    oncopylink={thread.copyLink}
    onrename={inThread() && thread.renamable ? rename : undefined}
    oncall={calls() ? call : undefined}
    onplaincall={props.onstartcall && props.onstartcallplain
      ? plainCall
      : undefined}
    onkill={inThread() && thread.killable ? kill : undefined}
  />{/if}
<MapRooms
  {t}
  lang={lang()}
  inbox={badge(personal.facts.current, "threads")}
  {rooms}
  oninbox={travel.inbox}
  onroom={travel.room}
/>

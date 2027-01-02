<script lang="ts">
  import { untrack } from "svelte";
  import type { ScheduledItem } from "../../../shared/schedule";
  import type { BrowserApplicationServices } from "../application/browser";
  import type { RootRoomSnapshot } from "../root-room/session";
  import UnsentMessages from "../schedule/UnsentMessages.svelte";
  import RoomSkeleton from "./RoomSkeleton.svelte";
  import RoomNotice from "./status/RoomNotice.svelte";
  let {
    snapshot,
    services,
    onretrycode,
  }: {
    snapshot: RootRoomSnapshot;
    services: BrowserApplicationServices;
    /** The room's code did not load (RoomShell): what asks for it again. */
    onretrycode?: () => void;
  } = $props();
  const application = untrack(() => services.state);
  const target = $derived.by(() => {
    const { route } = application.current;
    return route.kind === "room" ? route.target : null;
  });
  // Before the socket opens the snapshot has no room yet: the URL names it.
  const roomId = $derived(snapshot.roomId ?? target?.roomId ?? null);
  const gone = $derived(
    snapshot.phase === "removed" || snapshot.phase === "unavailable",
  );
  /** A click counts only on the room that is open now, not on one that this page already left. */
  const onCurrent = (act: () => void) => (event: MouseEvent) => {
    const from = event.currentTarget;
    if (
      services.active() &&
      from instanceof HTMLElement &&
      from.isConnected &&
      from
        .closest("[data-room-status]")
        ?.getAttribute("data-room-generation") ===
        String(services.rootRoom.read().generation)
    )
      act();
  };
  // A message of yours that waited in this room: it was not sent, and its text is still yours.
  let unsent = $state.raw<readonly ScheduledItem[]>([]);
  $effect(() => {
    const lost = gone ? roomId : null;
    unsent = [];
    if (!lost) return;
    let current = true;
    void services.actions.unsentScheduled(lost).then((items) => {
      if (current) unsent = items;
    });
    return () => (current = false);
  });
  const home = onCurrent(() => services.actions.home());
  const retry = onCurrent(() => services.actions.retryRoom());
  const retryCode = onCurrent(() => onretrycode?.());
  // The loading room's ←: the same back as the room's top bar (navigation/back.ts).
  const back = onCurrent(() => services.actions.back(services.actions.home));
</script>

{#if gone}<RoomNotice
    phase={snapshot.phase}
    generation={snapshot.generation}
    title={services.t(
      snapshot.phase === "removed"
        ? "Você foi removido desta sala."
        : "Você não tem acesso a esta sala.",
    )}
    t={services.t}
    onhome={home}
    onretry={snapshot.phase === "unavailable" ? retry : undefined}
    ><UnsentMessages t={services.t} items={unsent} /></RoomNotice
  >{:else if snapshot.phase === "stalled"}<RoomNotice
    phase={snapshot.phase}
    generation={snapshot.generation}
    title={services.t("Não deu para abrir a thread.")}
    t={services.t}
    onhome={home}
    onretry={retry}
  />{:else if onretrycode}<RoomNotice
    phase="no-code"
    generation={snapshot.generation}
    title={services.t("Não deu para carregar esta tela.")}
    t={services.t}
    onhome={home}
    onretry={retryCode}
  />{:else}<div
    data-room-status={snapshot.phase}
    data-room-generation={snapshot.generation}
    class="contents"
  >
    <RoomSkeleton
      {roomId}
      thread={target?.thread ?? "main"}
      {services}
      onhome={back}
      beside={target?.inbox === true}
    />
  </div>{/if}

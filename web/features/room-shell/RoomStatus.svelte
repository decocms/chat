<script lang="ts">
  import { untrack } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import RoomSkeleton from "./RoomSkeleton.svelte";
  import UnsentMessages from "../schedule/UnsentMessages.svelte";
  import type { ScheduledItem } from "../../../shared/schedule";
  import type { RootRoomSnapshot } from "../root-room/session";
  import type { BrowserApplicationServices } from "../application/browser";
  let {
    snapshot,
    services,
  }: { snapshot: RootRoomSnapshot; services: BrowserApplicationServices } =
    $props();
  const application = untrack(() => services.state);
  // Before the socket opens the snapshot has no room yet: the URL names it.
  const roomId = $derived(
    snapshot.roomId ??
      ($application.route.kind === "room"
        ? $application.route.target.roomId
        : null),
  );
  const thread = $derived(
    ($application.route.kind === "room"
      ? $application.route.target.thread
      : undefined) ?? "main",
  );
  const current = (event: Event) =>
    services.active() &&
    event.currentTarget instanceof HTMLElement &&
    event.currentTarget.isConnected &&
    event.currentTarget
      .closest("[data-room-status]")
      ?.getAttribute("data-room-generation") ===
      String(services.rootRoom.read().generation);
  // A message of yours that waited in this room: it was not sent, and its text is still yours.
  let unsent = $state<readonly ScheduledItem[]>([]);
  $effect(() => {
    const lost =
      snapshot.phase === "removed" || snapshot.phase === "unavailable"
        ? roomId
        : null;
    unsent = [];
    if (!lost) return;
    let current = true;
    void services.actions.unsentScheduled(lost).then((items) => {
      if (current) unsent = items;
    });
    return () => (current = false);
  });
  const home = (event: MouseEvent) => {
    if (current(event)) services.actions.home();
  };
  // The loading room's ←: the same back as the room's top bar (navigation/back.ts).
  const back = (event: MouseEvent) => {
    if (current(event)) services.actions.back(services.actions.home);
  };
</script>

{#if snapshot.phase === "removed" || snapshot.phase === "unavailable"}<main
    data-room-status={snapshot.phase}
    data-room-generation={snapshot.generation}
    class="mx-auto flex min-h-[50dvh] w-full max-w-xl flex-col justify-center gap-4 p-6 font-sans text-sm leading-6 text-foreground"
  >
    <ErrorState
      title={services.t(
        snapshot.phase === "removed"
          ? "Você foi removido desta sala."
          : "Você não tem acesso a esta sala.",
      )}
    />
    <UnsentMessages t={services.t} items={unsent} />
    {#if snapshot.phase === "unavailable"}<Button
        variant="outline"
        onclick={(event) => {
          if (current(event)) services.actions.retryRoom();
        }}>{services.t("Tentar de novo")}</Button
      >{/if}
    <Button variant="ghost" onclick={home}>{services.t("suas salas")}</Button>
  </main>{:else if snapshot.phase === "stalled"}<main
    data-room-status={snapshot.phase}
    data-room-generation={snapshot.generation}
    class="mx-auto flex min-h-[50dvh] w-full max-w-xl flex-col justify-center gap-4 p-6 font-sans text-sm leading-6 text-foreground"
  >
    <ErrorState title={services.t("Não deu para abrir a thread.")} />
    <Button
      variant="outline"
      onclick={(event) => {
        if (current(event)) services.actions.retryRoom();
      }}>{services.t("Tentar de novo")}</Button
    >
    <Button variant="ghost" onclick={home}>{services.t("suas salas")}</Button>
  </main>{:else}<div
    data-room-status={snapshot.phase}
    data-room-generation={snapshot.generation}
    class="contents"
  >
    <RoomSkeleton
      {roomId}
      {thread}
      {services}
      onhome={back}
      beside={$application.route.kind === "room" &&
        $application.route.target.inbox === true}
    />
  </div>{/if}

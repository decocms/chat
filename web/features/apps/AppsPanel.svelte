<script lang="ts">
  import { untrack } from "svelte";
  import { appFocusRequest } from "../room-layout/focus";
  import AppsList from "./panel/AppsList.svelte";
  import { createAppsPanel } from "./panel/appsPanel.svelte";
  import NoRoomAccess from "./panel/NoRoomAccess.svelte";
  import OpenApp from "./panel/OpenApp.svelte";
  import PinNotice from "./panel/PinNotice.svelte";
  import RemoveConnection from "./panel/RemoveConnection.svelte";
  import type { AppsProps } from "./types";
  /** The room's apps in the side panel: their list, or the open one. The same layout on a phone and on a computer. */
  let { props }: { props: AppsProps } = $props();
  const view = untrack(() => props.owner.state),
    pinView = untrack(() => props.owner.pin.state);
  const session = $derived(view.current);
  const denied = () => session.denied;
  const panel = createAppsPanel(
    () => props,
    () => session,
    () => pinView.current,
    () => appFocusRequest.current,
  );
</script>

{#if session.room}
  <section
    data-apps
    class={[
      "flex min-h-0 flex-1 flex-col font-sans text-foreground",
      panel.target
        ? "[&>[role=status]]:px-3 [&>[role=alert]]:px-3"
        : "gap-3 p-3",
    ]}
  >
    <PinNotice {panel} t={props.t} />
    {#if panel.target}<OpenApp {panel} {props} />{:else}<AppsList
        {panel}
        {props}
      />{/if}
  </section>
  {#if panel.removing}{#key panel.removing}<RemoveConnection
        {panel}
        connection={panel.removing}
        t={props.t}
      />{/key}{/if}
{:else if session.denied}<NoRoomAccess {props} {denied} />{/if}
